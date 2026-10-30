import { Page, Frame } from "playwright";
import { randomUUID } from "node:crypto";
import { BniReportType, MeetingDay } from "@prisma/client";
import { config } from "../config";
import { logger } from "../utils/logger";
import { shortDelay, mediumDelay, longDelay } from "../utils/delays";
import {
  getNextMeetingDay as getNextMeetingDayUtil,
  datepickerNavStep,
  type MeetingDay as MeetingDayType,
} from "../utils/meeting-schedule";
import { ymdToLocalDate } from "../utils/rt-lock-time";
import { formatDdmmyyyy, selectSlipsAuditRow, terminalSlipsResult } from "./slips-audit-rows";
import {
  bniChapterNamesMatch,
  ensureBniConnectChapterSelected,
} from "./chapter-select";
import { ensureBniDashboardReady, pageHasBniSidebar, pageShowsBniError, acceptBniPrivacySettingsIfPresent } from "./bni-login";

export interface DownloadResult {
  success: boolean;
  reportType: BniReportType;
  fileBuffer?: Buffer;
  fileName?: string;
  htmlContent?: string; // For "View on screen" mode
  /** SPONSOR failure only; diagnostic transport, never import content. */
  rejectedSponsorHtml?: string;
  error?: string;
  /**
   * SLIPS_AUDIT only. What the Slips Audit step established about the meeting it read:
   * "IMPORTED" = a Draft row was opened and its HTML returned for import;
   * "MEETING_COMPLETE" = BNI lists the meeting as Complete, so there is nothing to import.
   * The R&T lock records this on the job (rtLock.slipsOutcome) as proof of what was read.
   */
  slipsOutcome?: SlipsOutcome;
  /** SLIPS_AUDIT only: calendar date ("YYYY-MM-DD") of the BNI row that was actually read. */
  slipsMeetingDate?: string;
  /**
   * Set only on the placeholder processJob records for a report it skipped on a retry ("already
   * fetched"): when that earlier download began. The R&T lock promotion only accepts such a
   * placeholder as proof when that read began at or after the cutoff.
   */
  priorFetchStartedAt?: Date;
}

export type SlipsOutcome = "IMPORTED" | "MEETING_COMPLETE";

/**
 * Stamp the UI-verified chapter onto scraped HTML so the main app can verify
 * chapter identity when BNI's report body omits/hides the Chapter: value.
 */
export function stampVerifiedChapter(html: string, chapterName?: string): string {
  const name = chapterName?.trim();
  if (!name) return html;
  if (/<!--\s*BNI_CONNECT_ACTIVE_CHAPTER\s*=/i.test(html)) return html;
  return `<!-- BNI_CONNECT_ACTIVE_CHAPTER=${name} -->\n${html}`;
}

/**
 * Safely fill a date input with triple click and Tab
 */
async function fillDateInput(page: Page, inputSelector: string, dateValue: string): Promise<boolean> {
  try {
    const input = page.locator(inputSelector).first();
    if (await input.isVisible({ timeout: 4000 }).catch(() => false)) {
      await input.click().catch(() => {});
      await shortDelay();
      await input.click({ clickCount: 3 }).catch(() => {});
      await shortDelay();
      await input.fill(dateValue).catch(() => {});
      await shortDelay();
      await page.keyboard.press("Tab").catch(() => {});
      await mediumDelay();
      return true;
    }
  } catch {}
  return false;
}

/**
 * Select "View on screen" radio option safely
 */
async function selectViewOnScreen(page: Page): Promise<void> {
  // 1. Direct text or label click (most reliable in BNI Connect's MUI UI)
  try {
    const textLoc = page.getByText(/View on screen/i).first();
    if (await textLoc.isVisible({ timeout: 1500 }).catch(() => false)) {
      await textLoc.click({ timeout: 2000 }).catch(() => {});
      await shortDelay();
      return;
    }
  } catch {}

  // 2. Radio role or input with force: true
  try {
    const radio = page.getByRole("radio", { name: /View on screen/i }).first();
    if (await radio.count() > 0) {
      await radio.check({ force: true, timeout: 1500 }).catch(() => {});
      await shortDelay();
      return;
    }
  } catch {}

  // 3. Fallback via DOM evaluation
  try {
    await page.evaluate(() => {
      const inputs = Array.from(document.querySelectorAll('input[type="radio"]'));
      for (const input of inputs) {
        const label = input.closest("label") || document.querySelector(`label[for="${input.id}"]`);
        if (
          /screen/i.test((input as HTMLInputElement).value) ||
          /screen/i.test(label?.textContent || "") ||
          /screen/i.test(input.getAttribute("aria-label") || "")
        ) {
          (input as HTMLInputElement).checked = true;
          (input as HTMLInputElement).dispatchEvent(new Event("change", { bubbles: true }));
          (input as HTMLElement).click();
          break;
        }
      }
    });
    await shortDelay();
  } catch {}
}

/**
 * Click "Go" button safely
 */
async function clickGoButton(page: Page): Promise<void> {
  const button = page.getByRole("button", { name: /^Go$/i }).first();
  if (await button.isVisible({ timeout: 2000 }).catch(() => false)) {
    await button.click().catch(() => {});
    return;
  }
  const goText = page.getByText(/^Go$/i).first();
  if (await goText.isVisible({ timeout: 2000 }).catch(() => false)) {
    await goText.click().catch(() => {});
    return;
  }
  await page.locator('button:has-text("Go"), input[value="Go"]').first().click({ timeout: 3000 }).catch(() => {});
}

/**
 * Click "Close" button safely
 */
async function clickCloseButton(page: Page): Promise<void> {
  const candidates = [
    page.getByRole("button", { name: /Close/i }),
    page.locator('button:has-text("Close"), input[value="Close"]'),
    page.getByText(/^Close$/i),
  ];
  for (const loc of candidates) {
    if (await loc.first().isVisible({ timeout: 2000 }).catch(() => false)) {
      await loc.first().click().catch(() => {});
      await mediumDelay();
      return;
    }
  }
}

/**
 * True when the Chapter Reports list (with search box) is visible.
 * Do NOT use report title text alone — it appears on other pages and caused
 * navigateToChapterReports to skip navigation (e3c1ce1 regression).
 */
function chapterReportsSearchBox(page: Page) {
  return page
    .getByRole("textbox", { name: /search reports/i })
    .or(page.getByPlaceholder(/search reports/i))
    .or(page.locator('input[aria-label*="Search Reports" i], input[placeholder*="Search Reports" i], input[name*="search" i]'))
    .first();
}

async function isOnChapterReportsListPage(page: Page): Promise<boolean> {
  return chapterReportsSearchBox(page).isVisible({ timeout: 2000 }).catch(() => false);
}

function bniOriginFromPage(page: Page): string {
  let baseUrl = config.bni.baseUrl || "https://www.bniconnectglobal.com";
  try {
    const currentUrl = page.url();
    if (currentUrl.startsWith("http")) {
      baseUrl = new URL(currentUrl).origin;
    }
  } catch {}
  return baseUrl;
}

/** BNI Connect chapter reports — Country/Region/Chapter filters live on this tab. */
async function gotoChapterReportsTab(page: Page): Promise<void> {
  const url = `${bniOriginFromPage(page)}/web/reports?tab=chapter`;
  logger.info("Navigating directly to BNI Chapter Reports", { url });
  await page
    .goto(url, {
      waitUntil: "networkidle",
      timeout: 45000,
    })
    .catch((err) => {
      logger.warn("Direct Chapter Reports navigation warning", {
        error: err instanceof Error ? err.message : String(err),
      });
    });
  await mediumDelay();
  await chapterReportsSearchBox(page)
    .waitFor({ state: "visible", timeout: 25000 })
    .catch(() => {});
}

/**
 * Match complete visible report titles, never a grid containing several reports.
 */
function chapterReportTitleCandidates(page: Page, patterns: RegExp[]) {
  const exactPatterns = patterns.map((pattern) => new RegExp(`^(?:Chapter\\s+)?(?:${pattern.source})$`, pattern.flags));
  // getByText selects the title leaf even when the clickable card is a plain DIV.
  // The extra guard also rejects an ancestor matched by Chapter.*Sponsor Report.
  const candidates = exactPatterns.map((name) => page.getByText(name)
    .or(page.getByRole("link", { name })).or(page.getByRole("button", { name }))
    .or(page.getByRole("menuitem", { name })))
    .reduce((combined, candidate) => combined.or(candidate))
    .filter({ visible: true })
    .filter({ hasText: /^(?!(?:[\s\S]*\breport\b){2})[\s\S]*$/i });
  // A link/card and its nested title are one action. Keep its matching leaf;
  // independent accessible-only actions still count toward ambiguity.
  return candidates.filter({ hasNot: page.locator(":scope *").and(candidates) });
}

async function findChapterReportListItem(page: Page, patterns: RegExp[]) {
  const candidates = chapterReportTitleCandidates(page, patterns);
  const count = await candidates.count();
  if (count > 1) throw new Error("Ambiguous report selection in Chapter Reports list");
  return count === 1 ? candidates : null;
}

/**
 * Search and open a report by name on the Chapter Reports page
 */
async function searchAndOpenChapterReport(
  page: Page,
  query: string,
  reportNamePatterns: RegExp[]
): Promise<void> {
  const searchBox = chapterReportsSearchBox(page);
  const hasSearch = await searchBox.isVisible({ timeout: 5000 }).catch(() => false);
  if (!hasSearch) {
    throw new Error("Chapter Reports search box not visible — navigation to Reports > Chapter may have failed");
  }

  // Try an unfiltered match first (report may already be in view)
  let reportItem = await findChapterReportListItem(page, reportNamePatterns);

  if (!reportItem) {
    await searchBox.click().catch(() => {});
    await shortDelay();
    await searchBox.fill("");
    await shortDelay();
    if (query) {
      await searchBox.fill(query);
      await mediumDelay();
      await page.keyboard.press("Enter").catch(() => {});
      await mediumDelay();
    }
    reportItem = await findChapterReportListItem(page, reportNamePatterns);
  }

  if (!reportItem) {
    // Slow lists use the same safe title matching as the initial/search paths.
    await chapterReportTitleCandidates(page, reportNamePatterns).first()
      .waitFor({ state: "visible", timeout: 8000 }).catch(() => {});
    reportItem = await findChapterReportListItem(page, reportNamePatterns);
  }

  if (!reportItem) {
    const labels = reportNamePatterns.map((p) => p.source).join(", ");
    throw new Error(`Report not found in Chapter Reports list (${labels})`);
  }

  await reportItem.click();
  await longDelay();
}

/**
 * Get PALMS report from BNI Connect Global via "View on screen"
 * Scrapes the HTML table from the iframe instead of downloading
 */
export async function downloadPalmsReport(
  page: Page,
  reportMonth?: string | null,
  chapterName?: string
): Promise<DownloadResult> {
  try {
    logger.info("Starting PALMS report fetch", { reportMonth, chapterName });

    // STEP 1: Navigate to Reports > Chapter
    await navigateToChapterReports(page, chapterName);

    // STEP 2: Click on Summary PALMS Report
    logger.debug("Opening Summary PALMS Report");
    await searchAndOpenChapterReport(page, "PALMS", [
      /Summary PALMS Report/i,
      /Chapter\s*►?\s*Summary PALMS Report/i,
    ]);

    // STEP 3: Set date range
    if (reportMonth) {
      await setDateRange(page, reportMonth);
    } else {
      const now = new Date();
      const currentMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
      await setDateRange(page, currentMonth);
    }
    await mediumDelay();

    // STEP 4: Check "Include Dropped Members" if needed
    const checkbox = page.getByRole("checkbox", { name: "controlled" });
    if (await checkbox.isVisible({ timeout: 2000 }).catch(() => false)) {
      const isChecked = await checkbox.isChecked().catch(() => false);
      if (!isChecked) {
        await checkbox.check().catch(() => {});
        await shortDelay();
      }
    }

    // STEP 5: Select "View on screen" format
    logger.debug("Selecting View on screen format");
    await selectViewOnScreen(page);

    // STEP 6: Click Go and wait for iframe
    logger.debug("Clicking Go button");
    await clickGoButton(page);
    await mediumDelay();

    // Check if there's an error message or dialog
    const errorDialog = page.locator('[role="dialog"], .MuiAlert-root, .error-message');
    if (await errorDialog.isVisible({ timeout: 1500 }).catch(() => false)) {
      const errorText = await errorDialog.textContent();
      logger.warn("Dialog or error detected", { errorText });
    }

    logger.debug("Waiting for iframe to appear");
    await page.waitForSelector("iframe", { timeout: 45000 });
    await shortDelay();

    // STEP 7: Extract data from iframe
    logger.debug("Extracting data from iframe");
    let frame: Frame | null = null;
    const allIframes = await page.locator("iframe").all();
    for (const ifr of allIframes) {
      const handle = await ifr.elementHandle().catch(() => null);
      if (handle) {
        const f = await handle.contentFrame().catch(() => null);
        if (f) {
          const hasTable = await f.waitForSelector("#report_main1, table", { timeout: 4000 }).catch(() => null);
          if (hasTable) {
            frame = f;
            break;
          }
        }
      }
    }

    if (!frame) {
      const firstHandle = await page.locator("iframe").first().elementHandle().catch(() => null);
      frame = firstHandle ? await firstHandle.contentFrame().catch(() => null) : null;
      if (frame) {
        await frame.waitForSelector("#report_main1, table", { timeout: 25000 }).catch(() => null);
      }
    }

    if (!frame) {
      return {
        success: false,
        reportType: "PALMS",
        error: "Could not access report iframe content",
      };
    }
    await mediumDelay();

    const reportHtml = await frame.evaluate((): string => {
      const parts: string[] = [];
      const paramTable = document.querySelector("#parameter_table");
      if (paramTable) {
        parts.push(`<!-- PARAMETERS -->\n${paramTable.outerHTML}`);
      }
      const reportMain = document.querySelector("#report_main1");
      if (reportMain) {
        parts.push(`<!-- REPORT DATA -->\n${reportMain.outerHTML}`);
      } else {
        const tables = document.querySelectorAll("table");
        if (tables.length > 0) {
          parts.push(Array.from(tables).map((t: Element) => t.outerHTML).join("\n"));
        } else {
          parts.push(document.body.innerHTML);
        }
      }
      return parts.join("\n\n");
    });

    const parameterInfo = await frame.evaluate((): string => {
      const paramTable = document.querySelector("#parameter_table");
      return paramTable ? paramTable.textContent || "" : "";
    });

    logger.info("Report content extracted", {
      htmlLength: reportHtml.length,
      hasParameterInfo: !!parameterInfo,
    });

    const stampedHtml = stampVerifiedChapter(reportHtml, chapterName);
    const htmlBuffer = Buffer.from(stampedHtml, "utf-8");
    const fileName = `palms-report-${reportMonth || "current"}.html`;

    // STEP 8: Close the report dialog
    await clickCloseButton(page);

    return {
      success: true,
      reportType: "PALMS",
      fileBuffer: htmlBuffer,
      fileName,
      htmlContent: stampedHtml,
    };
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    logger.error("PALMS report fetch failed", { error: errorMessage });
    return {
      success: false,
      reportType: "PALMS",
      error: errorMessage,
    };
  }
}

/**
 * Set the date range for the PALMS report
 */
async function setDateRange(page: Page, reportMonth: string): Promise<void> {
  const [year, month] = reportMonth.split("-").map(Number);
  logger.debug("Setting date range", { year, month });

  const startDate = new Date(year, month - 1, 1);
  const now = new Date();
  let endDate = new Date(year, month, 0); // Last day of the month
  if (endDate > now) {
    endDate = now;
  }

  const formatDate = (d: Date) => {
    const dd = String(d.getDate()).padStart(2, "0");
    const mm = String(d.getMonth() + 1).padStart(2, "0");
    const yyyy = d.getFullYear();
    return `${dd}/${mm}/${yyyy}`;
  };

  const startDateStr = formatDate(startDate);
  const endDateStr = formatDate(endDate);

  logger.debug("Date strings", { startDateStr, endDateStr });

  await fillDateInput(page, 'input[name="endDate"], input#endDate', endDateStr);
  await fillDateInput(page, 'input[name="startDate"], input#startDate', startDateStr);

  logger.debug("Date range set", { start: startDateStr, end: endDateStr });
}

/**
 * Set the Sponsor report date range to lifetime: 01/01/2000 → today.
 */
export async function setSponsorLifetimeDateRange(page: Page, startDateStr = "01/01/2000"): Promise<void> {
  const now = new Date();
  const dd = String(now.getDate()).padStart(2, "0");
  const mm = String(now.getMonth() + 1).padStart(2, "0");
  const yyyy = now.getFullYear();
  const endDateStr = `${dd}/${mm}/${yyyy}`;

  logger.debug("Setting sponsor lifetime date range", { startDateStr, endDateStr });

  await fillDateInput(page, 'input[name="endDate"], input#endDate', endDateStr);
  await fillDateInput(page, 'input[name="startDate"], input#startDate', startDateStr);

  if (startDateStr === "01/01/2000") {
    const actualStart = await page.locator('input[name="startDate"], input#startDate').first().inputValue().catch(() => "");
    const actualEnd = await page.locator('input[name="endDate"], input#endDate').first().inputValue().catch(() => "");
    if (actualStart !== startDateStr || actualEnd !== endDateStr) {
      throw new Error("Sponsor lifetime date range could not be verified");
    }
  }

  logger.debug("Sponsor lifetime date range set", { start: startDateStr, end: endDateStr });
}

/**
 * Get Slips Audit report from BNI Connect Global
 */
export async function downloadSlipsAuditReport(
  page: Page,
  meetingDate?: string | null,
  chapterMeetingDay: MeetingDay = "WEDNESDAY",
  chapterName?: string
): Promise<DownloadResult> {
  try {
    logger.info("Starting Slips Audit report fetch", {
      meetingDate,
      chapterMeetingDay,
      chapterName,
    });

    // STEP 1: Navigate to Operations > Chapter > Meeting Management
    await longDelay();
    await dismissOpenDialogs(page);
    // Select chapter on Reports > Chapter (toolbar is not on /web/dashboard).
    await navigateToChapterReports(page, chapterName);

    logger.debug("Clicking Operations menu");
    await clickOperationsMenu(page);
    await mediumDelay();

    // Click "Operations" submenu item if visible
    const opsSubmenu = [
      page.getByRole("link", { name: /^Operations$/i }),
      page.getByRole("button", { name: /^Operations$/i }),
      page.locator('a:has-text("Operations")'),
      page.getByText(/^Operations$/i),
    ];
    for (const loc of opsSubmenu) {
      if (await loc.first().isVisible({ timeout: 1500 }).catch(() => false)) {
        await loc.first().click().catch(() => {});
        await mediumDelay();
        break;
      }
    }

    // Click "Meeting Management" link
    logger.debug("Clicking Meeting Management");
    const meetingMgmt = [
      page.getByRole("link", { name: /Meeting Management/i }),
      page.getByRole("button", { name: /Meeting Management/i }),
      page.locator('a:has-text("Meeting Management")'),
      page.getByText(/Meeting Management/i),
    ];
    let clickedMeetingMgmt = false;
    for (const loc of meetingMgmt) {
      if (await loc.first().isVisible({ timeout: 2500 }).catch(() => false)) {
        await loc.first().click().catch(() => {});
        clickedMeetingMgmt = true;
        break;
      }
    }
    if (!clickedMeetingMgmt) {
      await page.getByText(/Meeting Management/i).first().click({ timeout: 5000 }).catch(() => {});
    }
    await longDelay();

    // STEP 2: Click on View PALMS Summary
    logger.debug("Clicking View PALMS Summary");
    const viewPalmsSummary = [
      page.getByRole("link", { name: /View PALMS Summary/i }),
      page.getByRole("button", { name: /View PALMS Summary/i }),
      page.locator('a:has-text("View PALMS Summary")'),
      page.getByText(/View PALMS Summary/i),
    ];
    for (const loc of viewPalmsSummary) {
      if (await loc.first().isVisible({ timeout: 3000 }).catch(() => false)) {
        await loc.first().click().catch(() => {});
        break;
      }
    }
    await longDelay();

    // STEP 3: Select the meeting date
    // A meeting date ("YYYY-MM-DD") switches on STRICT mode: only the row for exactly that meeting
    // counts (see slips-audit-rows.ts). The R&T lock is the only caller that passes one.
    const strict = Boolean(meetingDate);
    const targetDate = meetingDate
      ? ymdToLocalDate(meetingDate)
      : getNextMeetingDayUtil(chapterMeetingDay as MeetingDayType);

    logger.debug("Selecting meeting date", {
      targetDate: targetDate.toISOString(),
      dayOfWeek: targetDate.toLocaleDateString("en-US", { weekday: "long" }),
    });

    const dateInput = page.locator('input#fromDate, input[name="Select Date"], [aria-label*="Select Date" i]').first();
    if (await dateInput.isVisible({ timeout: 5000 }).catch(() => false)) {
      await dateInput.click().catch(() => {});
      await mediumDelay();
      await page.waitForSelector("#ui-datepicker-div", { state: "visible", timeout: 15000 }).catch(() => null);

      for (let i = 0; i < 18; i++) {
        const shown = await page.evaluate(() => {
          const root = document.querySelector("#ui-datepicker-div");
          if (!root) return { month: "", year: "" };
          const read = (sel: string): string => {
            const el = root.querySelector(sel);
            if (!el) return "";
            if (el instanceof HTMLSelectElement) {
              return el.options[el.selectedIndex]?.text?.trim() || "";
            }
            return el.textContent?.trim() || "";
          };
          return {
            month: read(".ui-datepicker-month"),
            year: read(".ui-datepicker-year"),
          };
        });

        const step = datepickerNavStep(shown.month, parseInt(shown.year, 10), targetDate);
        if (step === "done") break;
        if (step === "unknown") {
          logger.warn("Could not read datepicker month; clicking day on current view", { shown });
          break;
        }
        const arrow = step === "next" ? ".ui-datepicker-next" : ".ui-datepicker-prev";
        await page.locator(`#ui-datepicker-div ${arrow}`).click().catch(() => {});
        await shortDelay();
      }

      const dayNumber = targetDate.getDate().toString();
      await page
        .locator("#ui-datepicker-div")
        .getByRole("link", { name: dayNumber, exact: true })
        .click()
        .catch(() => {});
      await mediumDelay();
    }

    // STEP 4: Click View Reports
    logger.debug("Clicking View Reports");
    const viewReportsBtn = [
      page.getByRole("button", { name: /View Reports/i }),
      page.locator('button:has-text("View Reports"), input[value="View Reports"]'),
      page.getByText(/View Reports/i),
    ];
    for (const loc of viewReportsBtn) {
      if (await loc.first().isVisible({ timeout: 3000 }).catch(() => false)) {
        await loc.first().click().catch(() => {});
        break;
      }
    }
    await longDelay();

    // STEP 5: Find Draft row and extract its actual meeting date
    await page.waitForSelector("table", { timeout: 30000 }).catch(() => null);
    await mediumDelay();

    const rowInfo = await page.evaluate(() => {
      const rows = document.querySelectorAll("table tr");
      const results: { date: string; status: string }[] = [];
      rows.forEach((row) => {
        const cells = row.querySelectorAll("td");
        if (cells.length >= 2) {
          const dateText = cells[0]?.textContent?.trim() || "";
          const statusLink = row.querySelector("a");
          const statusText = statusLink?.textContent?.trim() || "";
          if (dateText && statusText) {
            results.push({ date: dateText, status: statusText });
          }
        }
      });
      return results;
    });

    logger.info("PALMS Summary rows found", { rows: rowInfo });

    const targetDdmmyyyy = formatDdmmyyyy(targetDate);
    const selection = selectSlipsAuditRow(rowInfo, targetDdmmyyyy, strict);
    if (selection.kind === "NO_DRAFT" &&
        (!rowInfo.length || rowInfo.some(row => row.status !== "Complete"))) {
      throw new Error("Slips Audit: Complete rows could not be verified");
    }
    const terminal = terminalSlipsResult(selection, {
      targetDdmmyyyy,
      targetIso: strict ? (meetingDate as string) : targetDate.toISOString().split("T")[0],
      rows: rowInfo,
    });
    if (terminal) {
      if (selection.kind === "NO_DRAFT") {
        logger.info("No Draft slips found, all meetings are Complete");
      } else if (terminal.success) {
        logger.info("Slips Audit meeting is already Complete; nothing to import", { meeting: targetDdmmyyyy });
      } else {
        logger.error("Slips Audit row for the target meeting is not usable", { error: terminal.error });
      }
      return terminal;
    }
    // Only DRAFT reaches this point.
    const draftRow = (selection as Extract<typeof selection, { kind: "DRAFT" }>).row;

    let actualMeetingDate = targetDate.toISOString().split("T")[0];
    const dateMatch = draftRow.date.match(/(\d{1,2})\/(\d{1,2})\/(\d{4})/);
    if (dateMatch) {
      const [, day, month, year] = dateMatch;
      actualMeetingDate = `${year}-${month.padStart(2, "0")}-${day.padStart(2, "0")}`;
    }

    logger.info("Clicking Draft row", {
      actualMeetingDate,
      draftDate: draftRow.date,
      draftRowsFound: rowInfo.filter((r) => r.status === "Draft").length,
    });

    const draftLink = page
      .locator("tr", { hasText: draftRow.date })
      .getByRole("link", { name: "Draft", exact: true });
    await draftLink.first().click();
    const status = "Draft";

    await longDelay();

    // STEP 6: Extract data from datalist table
    await page.waitForSelector("#datalist, table", { timeout: 30000 });
    await mediumDelay();

    const meetingDateStr = actualMeetingDate;
    const reportHtml = await page.evaluate(({ meetingDate, reportStatus }) => {
      const parts: string[] = [];
      parts.push(`<!-- SLIPS AUDIT REPORT -->`);
      parts.push(`<!-- Meeting Date: ${meetingDate} -->`);
      parts.push(`<!-- Status: ${reportStatus} -->`);

      const datalist = document.querySelector("#datalist");
      if (datalist) {
        parts.push(`<!-- DATA TABLE -->\n${datalist.outerHTML}`);
      } else {
        const tables = document.querySelectorAll("table");
        if (tables.length > 0) {
          parts.push(Array.from(tables).map((t: Element) => t.outerHTML).join("\n"));
        }
      }
      return parts.join("\n\n");
    }, { meetingDate: meetingDateStr, reportStatus: status });

    logger.info("Slips Audit content extracted", {
      htmlLength: reportHtml.length,
      status,
      meetingDate: meetingDateStr,
    });

    const fileName = `slips-audit-${meetingDateStr}.html`;

    const backLink = page.getByRole("link", { name: "Back" });
    if (await backLink.isVisible({ timeout: 2000 }).catch(() => false)) {
      await backLink.click().catch(() => {});
      await mediumDelay();
    }

    return {
      success: true,
      reportType: "SLIPS_AUDIT",
      fileBuffer: Buffer.from(reportHtml, "utf-8"),
      fileName,
      htmlContent: reportHtml,
      // The date of the row that was actually read (in strict mode always the requested meeting).
      slipsOutcome: "IMPORTED",
      slipsMeetingDate: meetingDateStr,
    };
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    logger.error("Slips Audit report fetch failed", { error: errorMessage });
    return {
      success: false,
      reportType: "SLIPS_AUDIT",
      error: errorMessage,
    };
  }
}

/**
 * Get Sponsor report from BNI Connect Global via "View on screen"
 */
export type SponsorResultBinding = {
  generation: string;
  chapterName: string;
  dateFrom: string;
  dateTo: string;
};

export class SponsorExtractionError extends Error {
  constructor(message: string, readonly diagnosticHtml?: string) { super(message); }
}

/** Mark every pre-Go document/root. Navigation/new dialogs must replace these. */
export async function markSponsorReportGeneration(page: Page, generation: string): Promise<void> {
  for (const iframe of await page.locator("iframe").all()) {
    const handle = await iframe.elementHandle();
    const frame = handle ? await handle.contentFrame() : null;
    if (!frame) throw new Error("Cannot bind existing Sponsor frame");
    await frame.evaluate(token => document.documentElement.setAttribute("data-s21-before-generation", token), generation);
  }
  await page.evaluate(token => {
    for (const dialog of Array.from(document.querySelectorAll('[role="dialog"], .MuiDialog-root'))) {
      dialog.setAttribute("data-s21-before-generation", token);
    }
  }, generation);
}

// Serialized by Playwright: keep every DOM dependency inside this function.
function readSponsorReportDocument(input: { generation: string; dialogs?: boolean; containerVisible?: boolean }) {
  // Check the live document before serializing fragments: outerHTML loses both
  // ancestor styles and stylesheet rules. Layout rectangles are not required
  // (valid reports may be below the fold or use display:contents wrappers).
  const visibility = new Map<Element, boolean>();
  const visible = (element: Element): boolean => {
    const cached = visibility.get(element);
    if (cached !== undefined) return cached;
    const view = element.ownerDocument.defaultView;
    if (!view || element.hasAttribute("hidden") || element.getAttribute("aria-hidden")?.trim().toLowerCase() === "true") {
      visibility.set(element, false); return false;
    }
    const style = view.getComputedStyle(element);
    const parent = element.parentElement;
    // Native details rendering is not reflected in computed display/visibility.
    // Test each parent edge so nested open details cannot escape a closed outer
    // disclosure, while descendants of its first direct summary remain visible.
    const disclosed = !parent?.matches("details:not([open])") ||
      element === Array.from(parent.children).find(child => child.tagName === "SUMMARY");
    const result = style.display !== "none" && !/^(hidden|collapse)$/.test(style.visibility) &&
      style.contentVisibility !== "hidden" && (style.opacity === "" || Number(style.opacity) > 0) && disclosed && (!parent || visible(parent));
    visibility.set(element, result);
    return result;
  };
  const hiddenContent = (element: Element) => Array.from(element.querySelectorAll("*")).some(node =>
    ((node.matches("tr,td,th,caption,col,colgroup") || Boolean(node.textContent?.trim())) && !visible(node)) ||
    // Bare text under closed details has no element whose CSS can reveal it.
    (node.matches("details:not([open])") && Array.from(node.childNodes).some(child => child.nodeType === 3 && Boolean(child.textContent?.trim()))));
  const roots = input.dialogs
    ? Array.from(document.querySelectorAll('[role="dialog"], .MuiDialog-root')).filter(root => !root.parentElement?.closest('[role="dialog"], .MuiDialog-root'))
    : [document.documentElement];
  return roots.flatMap(root => {
    const fresh = root.getAttribute("data-s21-before-generation") !== input.generation && !root.closest('[hidden], [aria-hidden="true"]');
    const tables = Array.from(root.querySelectorAll("table")).filter(candidate => {
      const labels = Array.from(candidate.querySelectorAll("tr:first-child td, tr:first-child th"))
        .map(cell => (cell.textContent || "").replace(/\s+/g, " ").trim());
      return labels.includes("Sponsor Name") && (labels.includes("Total Members Sponsored") || labels.includes("Count")) &&
        Boolean(candidate.querySelector('tr[id^="__TOC_"]'));
    });
    if (!tables.length && !root.querySelector("#__bookmark_1, #parameter_table")) return [];
    const parameters = root.querySelectorAll("table[id='parameter_table']");
    const params = parameters.length === 1 ? parameters[0] : null;
    const parameter = (label: string) => {
      const cells = Array.from(params?.querySelectorAll("td,th") || []).filter(cell => cell.textContent?.trim() === label);
      if (cells.length !== 1) return "";
      let sibling = cells[0].nextElementSibling;
      while (sibling) {
        const text = sibling.textContent?.trim() || "";
        if (text) return /^[^:]+:$/.test(text) ? "" : text;
        sibling = sibling.nextElementSibling;
      }
      return "";
    };
    const hidden = input.containerVisible === false || !visible(root) || !params || !visible(params) ||
      hiddenContent(params) || tables.some(table => !visible(table) || hiddenContent(table));
    // Count headers are recognized as competing legacy sources, but only the
    // intended full Sponsor header may supply an extracted report.
    const intendedHeader = tables.length === 1 && Array.from(tables[0].querySelectorAll("tr:first-child td, tr:first-child th"))
      .some(cell => cell.textContent?.trim() === "Total Members Sponsored");
    return [{
      fresh,
      valid: tables.length === 1 && intendedHeader && !hidden,
      chapter: parameter("Chapter:"), from: parameter("From:"), to: parameter("To:"),
      html: tables.length === 1 && intendedHeader && !hidden ? ["<!-- SPONSOR REPORT -->", params?.outerHTML || "", tables[0].outerHTML].join("\n\n") : "",
      raw: root.outerHTML,
    }];
  });
}

function normalizeBniParamDate(value: string): string {
  const trimmed = value.trim();
  const match = /^(\d{1,2})\/(\d{1,2})\/(\d{2}|\d{4})$/.exec(trimmed);
  if (!match) return trimmed;
  const dd = match[1].padStart(2, "0");
  const mm = match[2].padStart(2, "0");
  const yyyy = match[3].length === 2 ? `20${match[3]}` : match[3];
  return `${dd}/${mm}/${yyyy}`;
}

export async function extractSponsorReportHtml(page: Page, binding?: SponsorResultBinding): Promise<string> {
  if (!binding?.generation || !binding.chapterName) throw new SponsorExtractionError("Missing intended Sponsor result binding");
  const candidates: ReturnType<typeof readSponsorReportDocument> = [];
  for (const iframe of await page.locator("iframe").all()) {
    const handle = await iframe.elementHandle().catch(() => null);
    const frame = handle ? await handle.contentFrame().catch(() => null) : null;
    if (!frame) throw new SponsorExtractionError("Cannot inspect Sponsor result frame");
    // An iframe document's computed styles cannot reveal a hidden embedding
    // element or its ancestors in the parent document. Check that boundary too.
    const containerVisible = await iframe.evaluate(element => {
      for (let node: Element | null = element; node; node = node.parentElement) {
        const view = node.ownerDocument.defaultView;
        if (!view || node.hasAttribute("hidden") || node.getAttribute("aria-hidden")?.trim().toLowerCase() === "true") return false;
        const style = view.getComputedStyle(node);
        if (style.display === "none" || /^(hidden|collapse)$/.test(style.visibility) ||
            style.contentVisibility === "hidden" || (style.opacity !== "" && !(Number(style.opacity) > 0))) return false;
        const parent: Element | null = node.parentElement;
        if (parent?.matches("details:not([open])") && node !== Array.from(parent.children).find(child => child.tagName === "SUMMARY")) return false;
      }
      return true;
    }).catch(() => false);
    await frame.waitForSelector("table", { timeout: 4000 }).catch(() => null);
    candidates.push(...await frame.evaluate(readSponsorReportDocument, { generation: binding.generation, containerVisible }));
  }
  candidates.push(...await page.evaluate(readSponsorReportDocument, { generation: binding.generation, dialogs: true }));
  const rejected = candidates.map(candidate => candidate.raw).join("\n<!-- separate rejected document -->\n");
  const fresh = candidates.filter(candidate => candidate.fresh);
  if (fresh.length !== 1) throw new SponsorExtractionError(fresh.length ? "Ambiguous fresh Sponsor results" : "No fresh Sponsor result", rejected || undefined);
  const result = fresh[0];
  const chapterMatches = !result.chapter || bniChapterNamesMatch(result.chapter, binding.chapterName);
  const fromMatches = normalizeBniParamDate(result.from) === normalizeBniParamDate(binding.dateFrom);
  const toMatches = normalizeBniParamDate(result.to) === normalizeBniParamDate(binding.dateTo);
  if (!result.valid || !chapterMatches || !fromMatches || !toMatches) {
    throw new SponsorExtractionError("Sponsor result type or intended parameters mismatch", rejected);
  }
  return result.html;
}

export async function downloadSponsorReport(
  page: Page,
  reportMonth?: string | null,
  chapterName?: string
): Promise<DownloadResult> {
  try {
    logger.info("Starting Sponsor report fetch", { reportMonth, chapterName });

    await navigateToChapterReports(page, chapterName);

    logger.debug("Opening Sponsor Report");
    await searchAndOpenChapterReport(page, "sponsor", [
      /Chapter\s*►?\s*Sponsor Report/i,
      /Sponsor Report/i,
    ]);

    await setSponsorLifetimeDateRange(page);
    await mediumDelay();

    logger.debug("Selecting View on screen format");
    await selectViewOnScreen(page);

    const now = new Date();
    const binding: SponsorResultBinding = {
      generation: randomUUID(), chapterName: chapterName || "",
      dateFrom: "01/01/2000", dateTo: formatDdmmyyyy(now),
    };
    await markSponsorReportGeneration(page, binding.generation);
    logger.debug("Clicking Go button");
    await clickGoButton(page);

    logger.debug("Waiting for sponsor report iframe to appear...");
    await page.waitForSelector("iframe", { timeout: 45000 }).catch(() => null);
    await shortDelay();

    logger.debug("Extracting report data");
    const reportHtml = await extractSponsorReportHtml(page, binding);

    if (!reportHtml || reportHtml.length < 100) {
      return {
        success: false,
        reportType: "SPONSOR",
        error: "Failed to extract sponsor report table from page or iframe",
      };
    }

    logger.info("Sponsor Report content extracted", {
      htmlLength: reportHtml.length,
    });

    const stampedHtml = stampVerifiedChapter(reportHtml, chapterName);
    const htmlBuffer = Buffer.from(stampedHtml, "utf-8");
    const fileName = `sponsor-report-${reportMonth || "current"}.html`;

    await clickCloseButton(page);

    return {
      success: true,
      reportType: "SPONSOR",
      fileBuffer: htmlBuffer,
      fileName,
      htmlContent: stampedHtml,
    };
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    logger.error("Sponsor report fetch failed", { error: errorMessage });
    return {
      success: false,
      reportType: "SPONSOR",
      error: errorMessage,
      ...(error instanceof SponsorExtractionError && error.diagnosticHtml ? { rejectedSponsorHtml: error.diagnosticHtml } : {}),
    };
  }
}

/**
 * Helper: Dismiss any open MUI dialogs that may block navigation
 */
async function dismissOpenDialogs(page: Page): Promise<void> {
  try {
    const dialog = page.locator(".MuiDialog-root");
    if (await dialog.isVisible({ timeout: 1000 }).catch(() => false)) {
      logger.debug("Found open dialog, dismissing");
      const closeBtn = page.getByRole("button", { name: "Close" });
      if (await closeBtn.isVisible({ timeout: 500 }).catch(() => false)) {
        await closeBtn.click().catch(() => {});
        await mediumDelay();
      } else {
        await page.keyboard.press("Escape").catch(() => {});
        await mediumDelay();
      }
    }
  } catch {
    // Ignore — no dialog to dismiss
  }
}

/**
 * Navigate to the BNI Connect dashboard to reset page state.
 */
async function navigateToDashboard(page: Page, chapterName?: string): Promise<void> {
  if ((await pageHasBniSidebar(page)) && !(await pageShowsBniError(page))) {
    logger.debug("Already on usable BNI page — skipping dashboard reload");
  } else {
    await ensureBniDashboardReady(page);
  }
  await mediumDelay();

  if (chapterName) {
    await ensureBniConnectChapterSelected(page, chapterName);
  }
}

/**
 * Debug helper: dump the first N <li> elements' text + whether they contain
 * an svg, so a navigation failure tells us exactly what was on screen
 * instead of requiring another blind selector guess.
 */
async function dumpSidebarForDebug(page: Page, count = 12): Promise<unknown[]> {
  return page
    .evaluate((n) =>
      Array.from(document.querySelectorAll("li"))
        .slice(0, n)
        .map((li, i) => ({
          i,
          hasSvg: !!li.querySelector("svg"),
          text: (li.textContent || "").trim().slice(0, 40),
        }))
    , count)
    .catch(() => []);
}

/**
 * Robust click for the Reports menu in BNI Connect sidebar.
 *
 * IMPORTANT: do NOT scope this to nav/.MuiDrawer-root/aside — BNI Connect
 * Global's sidebar <li> items are not wrapped in any of those containers.
 * A scoped locator silently matches zero elements and always falls through
 * to "not visible" (regression introduced and reverted — see c80265e).
 * clickOperationsMenu below uses the identical unscoped nth-child(3) pattern
 * and reliably works (Slips Audit succeeds), so mirror it exactly here.
 */
async function clickReportsMenu(page: Page): Promise<void> {
  // Primary: the 4th sidebar icon (Reports) in BNI Connect's MUI navigation
  const svgLoc = page.locator("li:nth-child(4) > .MuiBox-root > svg, li:nth-child(4) svg").first();
  if (await svgLoc.isVisible({ timeout: 5000 }).catch(() => false)) {
    await svgLoc.click().catch(() => {});
    await mediumDelay();
    return;
  }

  const candidateLocators = [
    page.getByRole("button", { name: /Reports/i }),
    page.getByRole("link", { name: /Reports/i }),
    page.locator('[aria-label*="Reports" i]'),
    page.locator('[title*="Reports" i]'),
  ];

  for (const loc of candidateLocators) {
    if (await loc.first().isVisible({ timeout: 1500 }).catch(() => false)) {
      await loc.first().click().catch(() => {});
      await mediumDelay();
      return;
    }
  }

  // Last resort: raw DOM evaluate — 4th <li> with an svg, or any li whose
  // text mentions "Reports". Bypasses Playwright role/accessibility lookup
  // entirely in case the sidebar has no ARIA roles at all.
  const clicked = await page
    .evaluate(() => {
      const allLis = Array.from(document.querySelectorAll("li"));
      const svgLis = allLis.filter((li) => li.querySelector("svg"));
      if (svgLis.length >= 4) {
        const target = svgLis[3].querySelector("svg, a, button") || svgLis[3];
        (target as HTMLElement).click();
        return true;
      }
      for (const li of allLis) {
        if (/Reports/i.test(li.textContent || "")) {
          const target = li.querySelector("a, button, svg") || li;
          (target as HTMLElement).click();
          return true;
        }
      }
      return false;
    })
    .catch(() => false);

  if (clicked) {
    await mediumDelay();
    return;
  }

  const navDump = await dumpSidebarForDebug(page);
  const url = page.url();
  const pageTitle = await page.title().catch(() => "");
  logger.error("Reports sidebar icon was not visible", { url, pageTitle, navDump });
  throw new Error(
    `Reports sidebar icon was not visible at ${url} (title: "${pageTitle}", nav: ${JSON.stringify(navDump).slice(0, 300)})`
  );
}

/**
 * Robust click for the Operations menu in BNI Connect sidebar
 */
async function clickOperationsMenu(page: Page): Promise<void> {
  // Primary: The 3rd sidebar icon (Operations) in BNI Connect's MUI navigation
  const svgLoc = page.locator("li:nth-child(3) > .MuiBox-root > svg, li:nth-child(3) svg").first();
  if (await svgLoc.isVisible({ timeout: 3000 }).catch(() => false)) {
    await svgLoc.click().catch(() => {});
    await mediumDelay();
    return;
  }

  const candidateLocators = [
    page.getByRole("button", { name: /Operations/i }),
    page.getByRole("link", { name: /Operations/i }),
    page.locator('[aria-label*="Operations" i]'),
    page.locator('[title*="Operations" i]'),
  ];

  for (const loc of candidateLocators) {
    if (await loc.first().isVisible({ timeout: 1500 }).catch(() => false)) {
      await loc.first().click().catch(() => {});
      await mediumDelay();
      return;
    }
  }

  await page.evaluate(() => {
    const allLis = Array.from(document.querySelectorAll("nav li, .MuiDrawer-root li, aside li, li"));
    const svgLis = allLis.filter(li => li.querySelector("svg"));
    if (svgLis.length >= 3) {
      const target = svgLis[2].querySelector("svg, a, button") || svgLis[2];
      (target as HTMLElement).click();
      return;
    }
    for (const li of allLis) {
      if (/Operations/i.test(li.textContent || "")) {
        const target = li.querySelector("a, button, svg") || li;
        (target as HTMLElement).click();
        return;
      }
    }
  });
  await mediumDelay();
}

/**
 * Robust click for the Chapter submenu link
 */
async function clickChapterReportsLink(page: Page): Promise<void> {
  const candidateLocators = [
    page.getByRole("link", { name: /^Chapter$/i }),
    page.getByRole("button", { name: /^Chapter$/i }),
    page.locator('a:has-text("Chapter"), button:has-text("Chapter"), [role="menuitem"]:has-text("Chapter")'),
    page.getByText(/^Chapter$/i),
  ];

  for (const loc of candidateLocators) {
    if (await loc.first().isVisible({ timeout: 2000 }).catch(() => false)) {
      await loc.first().click().catch(() => {});
      await mediumDelay();
      return;
    }
  }

  const clickedByText = await page
    .getByText("Chapter")
    .first()
    .click({ timeout: 10000 })
    .then(() => true)
    .catch(() => false);
  if (clickedByText) {
    await mediumDelay();
    return;
  }

  const navDump = await page
    .evaluate(() =>
      Array.from(document.querySelectorAll('a, button, [role="menuitem"]'))
        .slice(0, 20)
        .map((el) => (el.textContent || "").trim().slice(0, 30))
        .filter(Boolean)
    )
    .catch(() => []);
  logger.error("Chapter link was not visible after opening Reports", { url: page.url(), navDump });
  throw new Error(
    `Chapter link was not visible after opening Reports (seen: ${JSON.stringify(navDump).slice(0, 400)})`
  );
}

/**
 * Helper: Navigate to Reports > Chapter tab
 */
async function navigateToChapterReports(page: Page, chapterName?: string): Promise<void> {
  if (await isOnChapterReportsListPage(page)) {
    logger.debug("Already on Chapter Reports list page");
    if (chapterName) {
      await ensureBniConnectChapterSelected(page, chapterName, { stayOnCurrentPage: true });
    }
    return;
  }

  await dismissOpenDialogs(page);
  await acceptBniPrivacySettingsIfPresent(page);

  // Preferred path (manual flow): login → /web/reports?tab=chapter → chapter dropdown.
  if (!page.url().includes("/web/reports")) {
    await gotoChapterReportsTab(page);
  } else if (!(await isOnChapterReportsListPage(page))) {
    await gotoChapterReportsTab(page);
  }

  if (page.url().includes("/login")) {
    throw new Error(
      `BNI session expired mid-fetch — redirected to login while opening Chapter Reports (url: ${page.url()})`
    );
  }

  if (!(await isOnChapterReportsListPage(page))) {
    logger.warn("Direct Chapter Reports URL did not load list; falling back to sidebar navigation");
    await navigateToDashboard(page);
    if (page.url().includes("/login")) {
      throw new Error(
        `BNI session expired mid-fetch — redirected to login while navigating to Chapter Reports (url: ${page.url()})`
      );
    }
    await clickReportsMenu(page);
    await mediumDelay();
    await clickChapterReportsLink(page);
    await longDelay();
  }

  if (!(await isOnChapterReportsListPage(page))) {
    throw new Error(`Failed to reach Chapter Reports list (Search Reports box not visible) at ${page.url()}`);
  }

  if (chapterName) {
    await ensureBniConnectChapterSelected(page, chapterName, { stayOnCurrentPage: true });
  }
}

/**
 * Helper: Extract member data table from report iframe
 */
async function extractMemberTableFromIframe(page: Page): Promise<string> {
  await page.waitForSelector("iframe", { timeout: 60000 });
  await longDelay();

  const dialogIframe = page.locator(".MuiDialog-root iframe");
  const iframeElement = await dialogIframe.elementHandle({ timeout: 10000 })
    .catch(() => null) || await page.locator("iframe").elementHandle();
  if (!iframeElement) throw new Error("Could not find iframe element");

  const frame = await iframeElement.contentFrame();
  if (!frame) throw new Error("Could not access iframe content");

  await frame.waitForFunction(
    () => {
      const tables = document.querySelectorAll("table");
      return Array.from(tables).some(
        (t) => !t.id.includes("blanker") && t.querySelectorAll("td").length > 10
      );
    },
    { timeout: 45000 }
  );
  await mediumDelay();

  const html = await frame.evaluate((): string => {
    const tables = Array.from(document.querySelectorAll("table"));
    for (let i = 0; i < tables.length; i++) {
      const text = tables[i].innerHTML.toLowerCase();
      if (
        (text.includes("classification") || text.includes("company name") ||
         text.includes("join date") || text.includes("email")) &&
        (tables[i].querySelectorAll('td[colspan="2"]').length >= 2)
      ) {
        return tables[i].outerHTML;
      }
    }
    let largest = "";
    for (let i = 0; i < tables.length; i++) {
      const h = tables[i].outerHTML;
      if (h.length > largest.length) largest = h;
    }
    return largest;
  });

  return html;
}

/**
 * Get Chapter Roster Report from BNI Connect Global
 */
export async function downloadChapterRosterReport(
  page: Page,
  chapterName?: string
): Promise<DownloadResult> {
  try {
    logger.info("Starting Chapter Roster report fetch", { chapterName });
    await navigateToChapterReports(page, chapterName);

    logger.debug("Opening Chapter Roster Report");
    await searchAndOpenChapterReport(page, "roster", [/Chapter Roster Report/i, /Roster Report/i]);

    logger.debug("Selecting View on screen");
    await selectViewOnScreen(page);

    logger.debug("Clicking Go");
    await clickGoButton(page);
    await longDelay();

    logger.debug("Extracting from iframe");
    const reportHtml = await extractMemberTableFromIframe(page);

    logger.info("Chapter Roster content extracted", {
      htmlLength: reportHtml.length,
    });

    await clickCloseButton(page);

    return {
      success: true,
      reportType: "CHAPTER_ROSTER",
      fileBuffer: Buffer.from(reportHtml, "utf-8"),
      fileName: "chapter-roster.html",
      htmlContent: reportHtml,
    };
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    logger.error("Chapter Roster report fetch failed", { error: errorMessage });
    return {
      success: false,
      reportType: "CHAPTER_ROSTER",
      error: errorMessage,
    };
  }
}

/**
 * Get Member Training Report (Member Success Program) from BNI Connect Global
 */
export async function downloadMemberTrainingReport(
  page: Page,
  chapterName?: string
): Promise<DownloadResult> {
  try {
    logger.info("Starting Member Training report fetch", { chapterName });
    await navigateToChapterReports(page, chapterName);

    logger.debug("Opening Member Training Report");
    await searchAndOpenChapterReport(page, "training", [/Member Training Report/i, /Training Report/i]);

    logger.debug("Setting start date to 01/01/2011");
    await fillDateInput(page, 'input[name="startDate"], input#startDate', "01/01/2011");

    const now = new Date();
    const nextMonthEnd = new Date(now.getFullYear(), now.getMonth() + 2, 0);
    const endDateStr = `${String(nextMonthEnd.getDate()).padStart(2, "0")}/${String(nextMonthEnd.getMonth() + 1).padStart(2, "0")}/${nextMonthEnd.getFullYear()}`;

    logger.debug("Setting end date", { endDateStr });
    await fillDateInput(page, 'input[name="endDate"], input#endDate', endDateStr);

    logger.debug("Selecting View on screen");
    await selectViewOnScreen(page);

    logger.debug("Clicking Go");
    await clickGoButton(page);
    await longDelay();
    await longDelay();

    logger.debug("Extracting from iframe");
    const reportHtml = await extractMemberTableFromIframe(page);

    logger.info("Member Training content extracted", {
      htmlLength: reportHtml.length,
    });

    await clickCloseButton(page);

    return {
      success: true,
      reportType: "MEMBER_TRAINING",
      fileBuffer: Buffer.from(reportHtml, "utf-8"),
      fileName: "member-training.html",
      htmlContent: reportHtml,
    };
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    logger.error("Member Training report fetch failed", { error: errorMessage });
    return {
      success: false,
      reportType: "MEMBER_TRAINING",
      error: errorMessage,
    };
  }
}

/**
 * Get Visitor Report from BNI Connect Global
 */
export async function downloadVisitorReport(
  page: Page,
  reportMonth?: string | null,
  chapterName?: string
): Promise<DownloadResult> {
  try {
    logger.info("Starting Visitor report fetch", { reportMonth, chapterName });
    await navigateToChapterReports(page, chapterName);

    logger.debug("Opening Visitor Report");
    await searchAndOpenChapterReport(page, "visitor", [/Visitor Report/i]);

    await setSponsorLifetimeDateRange(page, "01/01/2010");
    await mediumDelay();

    logger.debug("Selecting View on screen format");
    await selectViewOnScreen(page);

    logger.debug("Clicking Go button");
    await clickGoButton(page);

    logger.debug("Waiting for report to generate...");
    await longDelay();
    await longDelay();

    logger.debug("Extracting data from iframe");
    const allIframes = await page.locator("iframe").all();
    let frame: Frame | null = null;
    for (const ifr of allIframes) {
      const handle = await ifr.elementHandle().catch(() => null);
      if (handle) {
        const f = await handle.contentFrame().catch(() => null);
        if (f) {
          const hasTable = await f.evaluate(() => !!document.querySelector("table")).catch(() => false);
          if (hasTable) {
            frame = f;
            break;
          }
        }
      }
    }

    if (!frame) {
      const firstHandle = await page.locator("iframe").first().elementHandle().catch(() => null);
      frame = firstHandle ? await firstHandle.contentFrame().catch(() => null) : null;
    }

    if (!frame) {
      return {
        success: false,
        reportType: "VISITOR",
        error: "Could not access report iframe content",
      };
    }

    const reportHtml = await frame.evaluate((): string => {
      const tables = document.querySelectorAll("table");
      if (tables.length > 0) {
        return Array.from(tables).map((t: Element) => t.outerHTML).join("\n");
      }
      return document.body.innerHTML;
    });

    const htmlBuffer = Buffer.from(reportHtml, "utf-8");
    const fileName = `visitor-report-${reportMonth || "current"}.html`;

    await clickCloseButton(page);

    return {
      success: true,
      reportType: "VISITOR",
      fileBuffer: htmlBuffer,
      fileName,
      htmlContent: reportHtml,
    };
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    logger.error("Visitor report fetch failed", { error: errorMessage });
    return {
      success: false,
      reportType: "VISITOR",
      error: errorMessage,
    };
  }
}

/**
 * Generic download function that routes to specific report downloaders
 */
export async function downloadReport(
  page: Page,
  reportType: BniReportType,
  reportMonth?: string | null,
  meetingDate?: string | null,
  chapterMeetingDay?: MeetingDay,
  chapterName?: string
): Promise<DownloadResult> {
  switch (reportType) {
    case "PALMS":
      return downloadPalmsReport(page, reportMonth, chapterName);

    case "SLIPS_AUDIT":
      return downloadSlipsAuditReport(page, meetingDate, chapterMeetingDay, chapterName);

    case "SPONSOR":
      return downloadSponsorReport(page, reportMonth, chapterName);

    case "CHAPTER_ROSTER":
      return downloadChapterRosterReport(page, chapterName);

    case "MEMBER_TRAINING":
      return downloadMemberTrainingReport(page, chapterName);

    case "VISITOR":
      return downloadVisitorReport(page, reportMonth, chapterName);

    default:
      return {
        success: false,
        reportType,
        error: `Unknown report type: ${reportType}`,
      };
  }
}
