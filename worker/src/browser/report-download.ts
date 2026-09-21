import { Page, Frame } from "playwright";
import { BniReportType, MeetingDay } from "@prisma/client";
import { logger } from "../utils/logger";
import { shortDelay, mediumDelay, longDelay } from "../utils/delays";
import {
  getNextMeetingDay as getNextMeetingDayUtil,
  datepickerNavStep,
  type MeetingDay as MeetingDayType,
} from "../utils/meeting-schedule";

export interface DownloadResult {
  success: boolean;
  reportType: BniReportType;
  fileBuffer?: Buffer;
  fileName?: string;
  htmlContent?: string; // For "View on screen" mode
  error?: string;
}

/**
 * Get PALMS report from BNI Connect Global via "View on screen"
 * Scrapes the HTML table from the iframe instead of downloading
 */
export async function downloadPalmsReport(
  page: Page,
  reportMonth?: string | null
): Promise<DownloadResult> {
  try {
    logger.info("Starting PALMS report fetch", { reportMonth });

    // ================================================
    // STEP 1: Navigate to Reports > Chapter
    // ================================================
    await longDelay();

    // Dismiss any open dialogs from previous reports
    await dismissOpenDialogs(page);

    // Return to dashboard so li:nth-child(4) resolves to the Reports icon
    // (SLIPS_AUDIT leaves the page deep in the Operations section)
    await navigateToDashboard(page);

    // Click the Reports menu icon (4th item in navigation)
    const navItemsPalms = await page.evaluate(() => {
      const lis = document.querySelectorAll("li");
      return Array.from(lis).slice(0, 10).map((li, i) => ({
        index: i + 1,
        hasMuiBox: !!li.querySelector(".MuiBox-root"),
        hasSvg: !!li.querySelector(".MuiBox-root > svg"),
        text: li.textContent?.trim().slice(0, 50) || "",
      }));
    });
    logger.info("Nav items before PALMS Reports click", { url: page.url(), navItemsPalms });

    logger.debug("Clicking Reports menu");
    await page.locator("li:nth-child(4) > .MuiBox-root > svg").click();
    await mediumDelay();

    // Click "Chapter" link
    logger.debug("Clicking Chapter reports");
    await page.getByRole("link", { name: "Chapter" }).click();
    await longDelay();

    // ================================================
    // STEP 2: Click on Summary PALMS Report
    // ================================================
    logger.debug("Clicking Summary PALMS Report");
    await page.getByText(/Summary PALMS Report/i).first().click();
    await longDelay();

    // ================================================
    // STEP 3: Set date range
    // ================================================
    if (reportMonth) {
      await setDateRange(page, reportMonth);
    } else {
      // Use current month
      const now = new Date();
      const currentMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
      await setDateRange(page, currentMonth);
    }

    await mediumDelay();

    // ================================================
    // STEP 4: Check "Include Dropped Members" if needed
    // ================================================
    const checkbox = page.getByRole("checkbox", { name: "controlled" });
    if (await checkbox.isVisible()) {
      const isChecked = await checkbox.isChecked();
      if (!isChecked) {
        await checkbox.check();
        await shortDelay();
      }
    }

    // ================================================
    // STEP 5: Select "View on screen" format
    // ================================================
    logger.debug("Selecting View on screen format");
    await page.getByRole("radio", { name: "View on screen" }).check();
    await mediumDelay();

    // ================================================
    // STEP 6: Click Go and wait for iframe
    // ================================================
    logger.debug("Clicking Go button");
    await page.getByRole("button", { name: "Go" }).click();

    // Wait for iframe to appear and load
    await longDelay();

    // Check if there's an error message or dialog
    const errorDialog = page.locator('[role="dialog"], .MuiAlert-root, .error-message');
    if (await errorDialog.isVisible({ timeout: 2000 }).catch(() => false)) {
      const errorText = await errorDialog.textContent();
      logger.warn("Dialog or error detected", { errorText });
    }

    // Wait for iframe to be visible (longer timeout for slow reports)
    logger.debug("Waiting for iframe to appear");
    await page.waitForSelector("iframe", { timeout: 60000 });
    await longDelay(); // Extra wait for iframe content to load

    // ================================================
    // STEP 7: Extract data from iframe
    // ================================================
    logger.debug("Extracting data from iframe");

    // Get iframe element and then access its frame
    const iframeElement = await page.locator("iframe").elementHandle();
    if (!iframeElement) {
      return {
        success: false,
        reportType: "PALMS",
        error: "Could not find iframe element",
      };
    }

    const frame = await iframeElement.contentFrame();
    if (!frame) {
      return {
        success: false,
        reportType: "PALMS",
        error: "Could not access iframe content",
      };
    }

    // Wait for report content to load inside iframe
    await frame.waitForSelector("#report_main1, table", { timeout: 30000 });
    await mediumDelay();

    // Get the full HTML content including parameter info for verification
    const reportHtml = await frame.evaluate((): string => {
      const parts: string[] = [];

      // Get parameter table (contains chapter name and date range)
      const paramTable = document.querySelector("#parameter_table");
      if (paramTable) {
        parts.push(`<!-- PARAMETERS -->\n${paramTable.outerHTML}`);
      }

      // Get the main report table
      const reportMain = document.querySelector("#report_main1");
      if (reportMain) {
        parts.push(`<!-- REPORT DATA -->\n${reportMain.outerHTML}`);
      } else {
        // Fallback: get all tables
        const tables = document.querySelectorAll("table");
        if (tables.length > 0) {
          parts.push(Array.from(tables).map((t: Element) => t.outerHTML).join("\n"));
        } else {
          // Last resort: get body content
          parts.push(document.body.innerHTML);
        }
      }

      return parts.join("\n\n");
    });

    // Also extract parameter info as text for logging
    const parameterInfo = await frame.evaluate((): string => {
      const paramTable = document.querySelector("#parameter_table");
      return paramTable ? paramTable.textContent || "" : "";
    });

    logger.info("Report content extracted", {
      htmlLength: reportHtml.length,
      hasParameterInfo: !!parameterInfo,
    });

    // Convert HTML to a buffer (we'll parse this as HTML in the import processor)
    const htmlBuffer = Buffer.from(reportHtml, "utf-8");
    const fileName = `palms-report-${reportMonth || "current"}.html`;

    // ================================================
    // STEP 8: Close the report dialog
    // ================================================
    await page.getByRole("button", { name: "Close" }).click();
    await mediumDelay();

    return {
      success: true,
      reportType: "PALMS",
      fileBuffer: htmlBuffer,
      fileName,
      htmlContent: reportHtml,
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
 * @param page Playwright page
 * @param reportMonth Month in YYYY-MM format
 */
async function setDateRange(page: Page, reportMonth: string): Promise<void> {
  const [year, month] = reportMonth.split("-").map(Number);

  logger.debug("Setting date range", { year, month });

  // Calculate start and end dates for the month
  const startDate = new Date(year, month - 1, 1);
  const endDate = new Date(year, month, 0); // Last day of the month

  // Format dates as DD/MM/YYYY for international locale input
  const formatDate = (d: Date) => {
    const dd = String(d.getDate()).padStart(2, "0");
    const mm = String(d.getMonth() + 1).padStart(2, "0");
    const yyyy = d.getFullYear();
    return `${dd}/${mm}/${yyyy}`;
  };

  const startDateStr = formatDate(startDate);
  const endDateStr = formatDate(endDate);

  logger.debug("Date strings", { startDateStr, endDateStr });

  // ================================================
  // Set End Date FIRST - to avoid validation issues
  // (End date must be >= start date, so set it first)
  // ================================================
  const endInput = page.locator('input[name="endDate"]');
  await endInput.click();
  await shortDelay();

  // Triple-click to select all, then type new value
  await endInput.click({ clickCount: 3 });
  await shortDelay();
  await endInput.fill(endDateStr);
  await shortDelay();

  // Press Tab to validate
  await page.keyboard.press("Tab");
  await mediumDelay();

  // ================================================
  // Set Start Date SECOND
  // ================================================
  const startInput = page.locator('input[name="startDate"]');
  await startInput.click();
  await shortDelay();

  // Triple-click to select all, then type new value
  await startInput.click({ clickCount: 3 });
  await shortDelay();
  await startInput.fill(startDateStr);
  await shortDelay();

  // Press Tab to move to next field and validate
  await page.keyboard.press("Tab");
  await mediumDelay();

  logger.debug("Date range set", {
    start: startDateStr,
    end: endDateStr,
  });
}

/**
 * Set the Sponsor report date range to lifetime: 01/01/2010 → today.
 * This gives us full sponsorship history for club tier calculation (PPT)
 * while still allowing date-based filtering for monthly scoring.
 */
async function setSponsorLifetimeDateRange(page: Page): Promise<void> {
  const startDateStr = "01/01/2010";
  const now = new Date();
  const dd = String(now.getDate()).padStart(2, "0");
  const mm = String(now.getMonth() + 1).padStart(2, "0");
  const yyyy = now.getFullYear();
  const endDateStr = `${dd}/${mm}/${yyyy}`;

  logger.debug("Setting sponsor lifetime date range", { startDateStr, endDateStr });

  // Set End Date FIRST (to avoid validation: end must be >= start)
  const endInput = page.locator('input[name="endDate"]');
  await endInput.click();
  await shortDelay();
  await endInput.click({ clickCount: 3 });
  await shortDelay();
  await endInput.fill(endDateStr);
  await shortDelay();
  await page.keyboard.press("Tab");
  await mediumDelay();

  // Set Start Date SECOND
  const startInput = page.locator('input[name="startDate"]');
  await startInput.click();
  await shortDelay();
  await startInput.click({ clickCount: 3 });
  await shortDelay();
  await startInput.fill(startDateStr);
  await shortDelay();
  await page.keyboard.press("Tab");
  await mediumDelay();

  logger.debug("Sponsor lifetime date range set", { start: startDateStr, end: endDateStr });
}

/**
 * Get Slips Audit report from BNI Connect Global
 * This is the weekly meeting slip data (Draft until finalized)
 *
 * @param page Playwright page
 * @param meetingDate Optional specific meeting date (YYYY-MM-DD), defaults to most recent meeting day
 * @param chapterMeetingDay The chapter's configured meeting day (defaults to WEDNESDAY for backward compatibility)
 */
export async function downloadSlipsAuditReport(
  page: Page,
  meetingDate?: string | null,
  chapterMeetingDay: MeetingDay = "WEDNESDAY"
): Promise<DownloadResult> {
  try {
    logger.info("Starting Slips Audit report fetch", { meetingDate, chapterMeetingDay });

    // ================================================
    // STEP 1: Navigate to Operations > Chapter > Meeting Management
    // ================================================
    await longDelay();

    // Click the 3rd menu item (Operations/Settings)
    logger.debug("Clicking Operations menu");
    await page.locator("li:nth-child(3) > .MuiBox-root > svg").click();
    await mediumDelay();

    // Click "Operations" submenu item
    logger.debug("Clicking Operations submenu");
    await page.getByRole("link", { name: "Operations" }).click();
    await mediumDelay();

    // Click "Meeting Management" link
    logger.debug("Clicking Meeting Management");
    await page.getByRole("link", { name: "Meeting Management" }).click();
    await longDelay();

    // ================================================
    // STEP 2: Click on View PALMS Summary
    // ================================================
    logger.debug("Clicking View PALMS Summary");
    await page.getByRole("link", { name: /View PALMS Summary/i }).first().click();
    await longDelay();

    // ================================================
    // STEP 3: Select the meeting date
    // ================================================
    const targetDate = meetingDate
      ? new Date(meetingDate)
      : getNextMeetingDayUtil(chapterMeetingDay as MeetingDayType);

    logger.debug("Selecting meeting date", {
      targetDate: targetDate.toISOString(),
      dayOfWeek: targetDate.toLocaleDateString("en-US", { weekday: "long" }),
    });

    // The "Select Date" field is a READONLY jQuery UI datepicker
    // (id="fromDate", class "hasDatepicker") — it cannot be typed into (.fill()
    // times out: "element is not editable"). Open the calendar, navigate to the
    // target month/year, then click the day. The calendar opens on the CURRENT
    // month, so without this navigation a next-month meeting (e.g. July 1 while
    // June is showing) had its bare day-number clicked on the wrong month → no
    // Draft row → fetch failure.
    const dateInput = page.getByRole("textbox", { name: "Select Date" });
    await dateInput.click();
    await mediumDelay();
    await page.waitForSelector("#ui-datepicker-div", { state: "visible", timeout: 15000 });

    // Navigate month-by-month to the target. The header is re-read each step so
    // this works whether month/year are <span>s or <select> dropdowns, and the
    // loop is capped so a disabled arrow (min/max date) can never spin forever.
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
      logger.debug("Slips Audit datepicker month navigation", {
        shown,
        target: `${targetDate.getMonth() + 1}/${targetDate.getFullYear()}`,
        step,
      });

      if (step === "done") break;
      if (step === "unknown") {
        logger.warn("Could not read datepicker month; clicking day on current view", { shown });
        break;
      }
      const arrow = step === "next" ? ".ui-datepicker-next" : ".ui-datepicker-prev";
      await page.locator(`#ui-datepicker-div ${arrow}`).click();
      await shortDelay();
    }

    // Click the day number within the (now-correct) month.
    const dayNumber = targetDate.getDate().toString();
    logger.info("Slips Audit selecting day on datepicker", {
      dayNumber,
      targetDate: targetDate.toISOString().split("T")[0],
    });
    await page
      .locator("#ui-datepicker-div")
      .getByRole("link", { name: dayNumber, exact: true })
      .click();
    await mediumDelay();

    // ================================================
    // STEP 4: Click View Reports
    // ================================================
    logger.debug("Clicking View Reports");
    await page.getByRole("button", { name: "View Reports" }).click();
    await longDelay();

    // ================================================
    // STEP 5: Find Draft row and extract its actual meeting date
    // ================================================
    // Wait for the table to load
    await page.waitForSelector("table", { timeout: 30000 });
    await mediumDelay();

    // Extract meeting dates and statuses from the results table
    // Each row has a date and a Draft/Complete link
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

    // Find the Draft row (skip Complete — already in PALMS)
    // Multiple meetings can be in Draft at once (this week + next week). Prefer
    // the row for the exact target meeting date; fall back to the first Draft.
    const targetDdmmyyyy = `${String(targetDate.getDate()).padStart(2, "0")}/${String(
      targetDate.getMonth() + 1
    ).padStart(2, "0")}/${targetDate.getFullYear()}`;
    const draftRow =
      rowInfo.find((r) => r.status === "Draft" && r.date === targetDdmmyyyy) ||
      rowInfo.find((r) => r.status === "Draft");

    if (!draftRow) {
      // No Draft data — all meetings are Complete (already in PALMS)
      logger.info("No Draft slips found, all meetings are Complete");
      return {
        success: false,
        reportType: "SLIPS_AUDIT",
        error: "No Draft slips found — all meetings already Complete (in PALMS)",
      };
    }

    // Parse the actual meeting date from the Draft row (format: DD/MM/YYYY)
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

    // Click the Draft link WITHIN the target row. Multiple meetings can be in
    // Draft, so an unscoped getByRole("link", { name: "Draft" }) matches 2+
    // elements → Playwright strict-mode violation (confirmed in prod 2026-07-01).
    // Scoping to the row holding the target date disambiguates.
    const draftLink = page
      .locator("tr", { hasText: draftRow.date })
      .getByRole("link", { name: "Draft", exact: true });
    await draftLink.first().click();
    const status = "Draft";

    await longDelay();

    // ================================================
    // STEP 6: Extract data from the datalist table
    // ================================================
    logger.debug("Extracting slip audit data");

    // Wait for the datalist to be visible
    await page.waitForSelector("#datalist, table", { timeout: 30000 });
    await mediumDelay();

    // Use the actual meeting date from the Draft row, not the calendar selection
    const meetingDateStr = actualMeetingDate;
    const reportHtml = await page.evaluate(({ meetingDate, reportStatus }) => {
      const parts: string[] = [];

      // Add metadata comment
      parts.push(`<!-- SLIPS AUDIT REPORT -->`);
      parts.push(`<!-- Meeting Date: ${meetingDate} -->`);
      parts.push(`<!-- Status: ${reportStatus} -->`);

      // Get the datalist table
      const datalist = document.querySelector("#datalist");
      if (datalist) {
        parts.push(`<!-- DATA TABLE -->\n${datalist.outerHTML}`);
      } else {
        // Fallback: get all tables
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

    // ================================================
    // STEP 7: Go back to the summary page
    // ================================================
    const backLink = page.getByRole("link", { name: "Back" });
    if (await backLink.isVisible({ timeout: 2000 }).catch(() => false)) {
      await backLink.click();
      await mediumDelay();
    }

    return {
      success: true,
      reportType: "SLIPS_AUDIT",
      fileBuffer: Buffer.from(reportHtml, "utf-8"),
      fileName,
      htmlContent: reportHtml,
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

// Note: getMostRecentMeetingDay is now imported from ../utils/meeting-schedule
// The old hardcoded Wednesday implementation has been removed

/**
 * Get Sponsor report from BNI Connect Global via "View on screen"
 * Shows sponsorship tree data for members
 *
 * @param page Playwright page
 * @param reportMonth Optional month in YYYY-MM format, defaults to current month
 */
export async function downloadSponsorReport(
  page: Page,
  reportMonth?: string | null
): Promise<DownloadResult> {
  try {
    logger.info("Starting Sponsor report fetch", { reportMonth });

    // ================================================
    // STEP 1: Navigate to Reports > Chapter
    // ================================================
    await longDelay();

    // Dismiss any open dialogs from previous reports
    await dismissOpenDialogs(page);

    // Return to dashboard so li:nth-child(4) resolves to the Reports icon
    await navigateToDashboard(page);

    // Click the Reports menu icon (4th item in navigation)
    logger.debug("Clicking Reports menu");
    await page.locator("li:nth-child(4) > .MuiBox-root > svg").click();
    await mediumDelay();

    // Click "Chapter" link
    logger.debug("Clicking Chapter reports");
    await page.getByRole("link", { name: "Chapter" }).click();
    await longDelay();

    // ================================================
    // STEP 2: Search for and click Sponsor Report
    // ================================================
    logger.debug("Searching for Sponsor Report");
    const searchBox = page.getByRole("textbox", { name: "Search Reports" });
    if (await searchBox.isVisible({ timeout: 3000 }).catch(() => false)) {
      await searchBox.click();
      await shortDelay();
      await searchBox.fill("sponsor");
      await mediumDelay();
    }

    // Click on "Sponsor Report" in search results or report list
    logger.debug("Clicking Sponsor Report");
    await page.getByText(/Sponsor Report/i).first().click();
    await longDelay();

    // ================================================
    // STEP 3: Set date range — lifetime (01/01/2010 to today)
    // Always fetches full history so we can:
    // - Calculate lifetime club tiers (Silver/Gold/Vilfredo/Diamond) for PPT
    // - Filter by applicationDate for monthly scoring
    // ================================================
    await setSponsorLifetimeDateRange(page);

    await mediumDelay();

    // ================================================
    // STEP 4: Select "View on screen" format
    // ================================================
    logger.debug("Selecting View on screen format");
    await page.getByRole("radio", { name: "View on screen" }).check();
    await mediumDelay();

    // ================================================
    // STEP 5: Click Go and wait for iframe
    // ================================================
    logger.debug("Clicking Go button");
    await page.getByRole("button", { name: "Go" }).click();

    // Wait longer for the report to generate (sponsor report can be slow)
    logger.debug("Waiting for report to generate...");
    await longDelay();
    await longDelay(); // Extra wait for large reports

    // ================================================
    // STEP 6: Extract data - check for iframe first, then modal dialog
    // ================================================
    logger.debug("Extracting report data");

    let reportHtml = "";
    let parameterInfo = "";

    // First, check if there's an iframe (some reports use iframe)
    const hasIframe = await page.locator("iframe").count() > 0;

    if (hasIframe) {
      logger.debug("Found iframe, attempting to extract from iframe");
      try {
        await page.waitForSelector("iframe", { timeout: 30000 });
        await longDelay();

        const iframeElement = await page.locator("iframe").elementHandle();
        if (iframeElement) {
          const frame = await iframeElement.contentFrame();
          if (frame) {
            await frame.waitForSelector("body", { timeout: 10000 });
            await mediumDelay();

            reportHtml = await frame.evaluate((): string => {
              const parts: string[] = [];
              parts.push(`<!-- SPONSOR REPORT -->`);

              const paramTable = document.querySelector("#parameter_table");
              if (paramTable) {
                parts.push(`<!-- PARAMETERS -->\n${paramTable.outerHTML}`);
              }

              const bookmarkContent = document.querySelector("#__bookmark_1");
              if (bookmarkContent) {
                parts.push(`<!-- REPORT DATA -->\n${bookmarkContent.outerHTML}`);
              } else {
                const tables = document.querySelectorAll("table");
                if (tables.length > 0) {
                  parts.push(Array.from(tables).map((t: Element) => t.outerHTML).join("\n"));
                }
              }

              return parts.join("\n\n");
            });

            parameterInfo = await frame.evaluate((): string => {
              const paramTable = document.querySelector("#parameter_table");
              return paramTable ? paramTable.textContent || "" : "";
            });
          }
        }
      } catch (e) {
        logger.debug("Iframe extraction failed, will try modal dialog");
      }
    }

    // If iframe extraction failed or no iframe, try modal dialog extraction
    if (!reportHtml || reportHtml.length < 100) {
      logger.debug("Extracting from modal dialog");

      // Wait for the modal dialog with report content
      await page.waitForSelector('[role="dialog"], .MuiDialog-root, .MuiModal-root', { timeout: 30000 });
      await mediumDelay();

      // Extract from the modal dialog
      reportHtml = await page.evaluate((): string => {
        const parts: string[] = [];
        parts.push(`<!-- SPONSOR REPORT -->`);

        // Find the modal/dialog content
        const dialog = document.querySelector('[role="dialog"], .MuiDialog-root, .MuiModal-root');
        if (!dialog) {
          return "<!-- No dialog found -->";
        }

        // Extract parameters section
        const paramsSection = dialog.querySelector('.MuiBox-root');
        const paramsText = dialog.textContent || "";

        // Try to extract chapter, date range from text
        const chapterMatch = paramsText.match(/Chapter[:\s]*([^\n]+)/i);
        const fromMatch = paramsText.match(/From[:\s]*(\d{1,2}\/\d{1,2}\/\d{2,4})/i);
        const toMatch = paramsText.match(/To[:\s]*(\d{1,2}\/\d{1,2}\/\d{2,4})/i);

        if (chapterMatch || fromMatch || toMatch) {
          parts.push(`<!-- PARAMETERS -->`);
          parts.push(`<!-- Chapter: ${chapterMatch ? chapterMatch[1].trim() : "Unknown"} -->`);
          parts.push(`<!-- From: ${fromMatch ? fromMatch[1] : "Unknown"} -->`);
          parts.push(`<!-- To: ${toMatch ? toMatch[1] : "Unknown"} -->`);
        }

        // Find all tables in the dialog
        const tables = dialog.querySelectorAll("table");
        if (tables.length > 0) {
          parts.push(`<!-- REPORT DATA -->`);
          tables.forEach((table, index) => {
            parts.push(`<!-- Table ${index + 1} -->\n${table.outerHTML}`);
          });
        } else {
          // Fallback: get the entire dialog content
          parts.push(`<!-- DIALOG CONTENT -->\n${dialog.innerHTML}`);
        }

        return parts.join("\n\n");
      });

      parameterInfo = await page.evaluate((): string => {
        const dialog = document.querySelector('[role="dialog"], .MuiDialog-root, .MuiModal-root');
        if (!dialog) return "";

        const text = dialog.textContent || "";
        const chapterMatch = text.match(/Chapter[:\s]*([^\n]+)/i);
        const fromMatch = text.match(/From[:\s]*(\d{1,2}\/\d{1,2}\/\d{2,4})/i);
        const toMatch = text.match(/To[:\s]*(\d{1,2}\/\d{1,2}\/\d{2,4})/i);

        return `Chapter: ${chapterMatch ? chapterMatch[1].trim() : "Unknown"}, From: ${fromMatch ? fromMatch[1] : "Unknown"}, To: ${toMatch ? toMatch[1] : "Unknown"}`;
      });
    }

    logger.info("Sponsor Report content extracted", {
      htmlLength: reportHtml.length,
      hasParameterInfo: !!parameterInfo,
    });

    // Convert HTML to a buffer
    const htmlBuffer = Buffer.from(reportHtml, "utf-8");
    const fileName = `sponsor-report-${reportMonth || "current"}.html`;

    // ================================================
    // STEP 7: Close the report dialog
    // ================================================
    await page.getByRole("button", { name: "Close" }).click();
    await mediumDelay();

    return {
      success: true,
      reportType: "SPONSOR",
      fileBuffer: htmlBuffer,
      fileName,
      htmlContent: reportHtml,
    };
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    logger.error("Sponsor report fetch failed", { error: errorMessage });
    return {
      success: false,
      reportType: "SPONSOR",
      error: errorMessage,
    };
  }
}

/**
 * Helper: Dismiss any open MUI dialogs that may block navigation
 */
async function dismissOpenDialogs(page: Page): Promise<void> {
  try {
    // Check for open MUI dialogs and close them
    const dialog = page.locator(".MuiDialog-root");
    if (await dialog.isVisible({ timeout: 1000 }).catch(() => false)) {
      logger.debug("Found open dialog, dismissing");
      // Try Close button first
      const closeBtn = page.getByRole("button", { name: "Close" });
      if (await closeBtn.isVisible({ timeout: 500 }).catch(() => false)) {
        await closeBtn.click();
        await mediumDelay();
      } else {
        // Press Escape as fallback
        await page.keyboard.press("Escape");
        await mediumDelay();
      }
    }
  } catch {
    // Ignore — no dialog to dismiss
  }
}

/**
 * Navigate to the BNI Connect dashboard to reset page state.
 * Each report download function must call this before clicking any sidebar nav
 * icon, because prior reports (especially SLIPS_AUDIT which navigates through
 * the Operations section) leave the browser on a non-dashboard URL where
 * li:nth-child(N) targets a completely different DOM structure.
 */
async function navigateToDashboard(page: Page): Promise<void> {
  const origin = new URL(page.url()).origin;
  await page.goto(`${origin}/web/dashboard`, {
    waitUntil: "domcontentloaded",
    timeout: 15000,
  });
  await mediumDelay();
}

/**
 * Helper: Navigate to Reports > Chapter tab
 */
async function navigateToChapterReports(page: Page): Promise<void> {
  await longDelay();

  // Dismiss any open dialogs/iframes from previous reports
  await dismissOpenDialogs(page);

  // Return to dashboard so li:nth-child(4) resolves to the Reports icon
  await navigateToDashboard(page);

  // Capture page state for debugging nav selector issues
  const navItems = await page.evaluate(() => {
    const lis = document.querySelectorAll("li");
    return Array.from(lis).slice(0, 10).map((li, i) => ({
      index: i + 1,
      hasMuiBox: !!li.querySelector(".MuiBox-root"),
      hasSvg: !!li.querySelector(".MuiBox-root > svg"),
      text: li.textContent?.trim().slice(0, 50) || "",
    }));
  });
  logger.info("Nav items at Reports navigation point", { url: page.url(), navItems });

  logger.debug("Clicking Reports menu");
  await page.locator("li:nth-child(4) > .MuiBox-root > svg").click();
  await mediumDelay();
  logger.debug("Clicking Chapter reports");
  await page.getByRole("link", { name: "Chapter" }).click();
  await longDelay();
}

/**
 * Helper: Extract member data table from report iframe
 * Finds the table containing member data (Classification, Company Name, Email, or Join Date headers)
 */
async function extractMemberTableFromIframe(page: Page): Promise<string> {
  await page.waitForSelector("iframe", { timeout: 60000 });
  await longDelay();

  // Find the report iframe (inside MUI dialog, not header iframes)
  const dialogIframe = page.locator(".MuiDialog-root iframe");
  const iframeElement = await dialogIframe.elementHandle({ timeout: 10000 })
    .catch(() => null) || await page.locator("iframe").elementHandle();
  if (!iframeElement) throw new Error("Could not find iframe element");

  const frame = await iframeElement.contentFrame();
  if (!frame) throw new Error("Could not access iframe content");

  // Wait for a table with actual data (not the __header_blanker table)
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

  // Find the table with member data by checking for known column headers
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
    // Fallback: return largest table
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
 * Extracts: Member Name, Classification (BNI Category), Company Name, Phone
 */
export async function downloadChapterRosterReport(
  page: Page
): Promise<DownloadResult> {
  try {
    logger.info("Starting Chapter Roster report fetch");

    // Navigate to Reports > Chapter
    await navigateToChapterReports(page);

    // Click Chapter Roster Report
    logger.debug("Clicking Chapter Roster Report");
    await page.getByText("Chapter Roster Report", { exact: true }).click();
    await longDelay();

    // Select "View on screen"
    logger.debug("Selecting View on screen");
    await page.getByText("View on screen").click();
    await mediumDelay();

    // Click Go
    logger.debug("Clicking Go");
    await page.getByRole("button", { name: "Go" }).click();
    await longDelay();

    // Extract from iframe
    logger.debug("Extracting from iframe");
    const reportHtml = await extractMemberTableFromIframe(page);

    logger.info("Chapter Roster content extracted", {
      htmlLength: reportHtml.length,
    });

    // Close the report
    await page.getByRole("button", { name: "Close" }).click();
    await mediumDelay();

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
 * Extracts: Member Name, Join Date, Phone, Email
 *
 * Uses start date 01/01/2011 and end date = end of next month
 * to capture all historical MSP data
 */
export async function downloadMemberTrainingReport(
  page: Page
): Promise<DownloadResult> {
  try {
    logger.info("Starting Member Training report fetch");

    // Navigate to Reports > Chapter
    await navigateToChapterReports(page);

    // Click Member Training Report
    logger.debug("Clicking Member Training Report");
    await page.getByText("Member Training Report", { exact: true }).click();
    await longDelay();

    // Set start date to 01/01/2011 (capture all historical data)
    logger.debug("Setting start date to 01/01/2011");
    const startInput = page.locator('input[name="startDate"]');
    await startInput.click({ clickCount: 3 });
    await shortDelay();
    await startInput.fill("01/01/2011");
    await page.keyboard.press("Tab");
    await mediumDelay();

    // Set end date to end of next month
    const now = new Date();
    const nextMonthEnd = new Date(now.getFullYear(), now.getMonth() + 2, 0);
    const endDateStr = `${String(nextMonthEnd.getDate()).padStart(2, "0")}/${String(nextMonthEnd.getMonth() + 1).padStart(2, "0")}/${nextMonthEnd.getFullYear()}`;

    logger.debug("Setting end date", { endDateStr });
    const endInput = page.locator('input[name="endDate"]');
    await endInput.click({ clickCount: 3 });
    await shortDelay();
    await endInput.fill(endDateStr);
    await page.keyboard.press("Tab");
    await mediumDelay();

    // Event Types should already default to "*Member Success Program"
    // Select "View on screen"
    logger.debug("Selecting View on screen");
    await page.getByText("View on screen").click();
    await mediumDelay();

    // Click Go
    logger.debug("Clicking Go");
    await page.getByRole("button", { name: "Go" }).click();

    // This report may take longer (large date range)
    await longDelay();
    await longDelay();

    // Extract from iframe
    logger.debug("Extracting from iframe");
    const reportHtml = await extractMemberTableFromIframe(page);

    logger.info("Member Training content extracted", {
      htmlLength: reportHtml.length,
    });

    // Close the report
    await page.getByRole("button", { name: "Close" }).click();
    await mediumDelay();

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
 * Generic download function that routes to specific report downloaders
 */
export async function downloadReport(
  page: Page,
  reportType: BniReportType,
  reportMonth?: string | null,
  meetingDate?: string | null,
  chapterMeetingDay?: MeetingDay
): Promise<DownloadResult> {
  switch (reportType) {
    case "PALMS":
      return downloadPalmsReport(page, reportMonth);

    case "SLIPS_AUDIT":
      return downloadSlipsAuditReport(page, meetingDate, chapterMeetingDay);

    case "SPONSOR":
      return downloadSponsorReport(page, reportMonth);

    case "CHAPTER_ROSTER":
      return downloadChapterRosterReport(page);

    case "MEMBER_TRAINING":
      return downloadMemberTrainingReport(page);

    case "VISITOR":
      return downloadVisitorReport(page, reportMonth);

    default:
      return {
        success: false,
        reportType,
        error: `Unknown report type: ${reportType}`,
      };
  }
}
export async function downloadVisitorReport(
  page: Page,
  reportMonth?: string | null
): Promise<DownloadResult> {
  try {
    logger.info("Starting Visitor report fetch", { reportMonth });

    await longDelay();
    await dismissOpenDialogs(page);
    await navigateToDashboard(page);

    logger.debug("Clicking Reports menu");
    await page.locator("li:nth-child(4) > .MuiBox-root > svg").click();
    await mediumDelay();

    logger.debug("Clicking Chapter reports");
    await page.getByRole("link", { name: "Chapter" }).click();
    await longDelay();

    logger.debug("Searching for Visitor Report");
    const searchBox = page.getByRole("textbox", { name: "Search Reports" });
    await searchBox.click();
    await shortDelay();
    await searchBox.fill("visitor");
    await mediumDelay();

    logger.debug("Clicking Visitor Report");
    await page.getByText("Visitor Report").click();
    await longDelay();

    // Visitor report might need a date range. Let's just use the lifetime or current month.
    // If it requires dates like Sponsor report, we need to set them.
    // We can reuse setSponsorLifetimeDateRange for now, as it sets 01/01/2010 to today, which covers everything.
    // Actually, Visitor Report might have standard date pickers. Let's try lifetime first.
    await setSponsorLifetimeDateRange(page);

    await mediumDelay();

    logger.debug("Selecting View on screen format");
    await page.getByRole("radio", { name: "View on screen" }).check();
    await mediumDelay();

    logger.debug("Clicking Go button");
    await page.getByRole("button", { name: "Go" }).click();

    logger.debug("Waiting for report to generate...");
    await longDelay();
    await longDelay();

    logger.debug("Extracting report data");
    let reportHtml = "";

    const hasIframe = await page.locator("iframe").count() > 0;
    if (hasIframe) {
      logger.debug("Found iframe, attempting to extract from iframe");
      try {
        await page.waitForSelector("iframe", { timeout: 30000 });
        await longDelay();

        const iframeElement = await page.locator("iframe").elementHandle();
        if (iframeElement) {
          const frame = await iframeElement.contentFrame();
          if (frame) {
            await frame.waitForSelector("body", { timeout: 10000 });
            await mediumDelay();

            reportHtml = await frame.evaluate((): string => {
              const parts: string[] = [];
              parts.push(`<!-- VISITOR REPORT -->`);

              const paramTable = document.querySelector("#parameter_table");
              if (paramTable) {
                parts.push(`<!-- PARAMETERS -->\n${paramTable.outerHTML}`);
              }

              const bookmarkContent = document.querySelector("#__bookmark_1");
              if (bookmarkContent) {
                parts.push(`<!-- REPORT DATA -->\n${bookmarkContent.outerHTML}`);
              } else {
                const tables = document.querySelectorAll("table");
                if (tables.length > 0) {
                  parts.push(Array.from(tables).map((t: Element) => t.outerHTML).join("\n"));
                }
              }

              return parts.join("\n\n");
            });
          }
        }
      } catch (e) {
        logger.debug("Iframe extraction failed");
      }
    }

    if (!reportHtml) {
      logger.debug("Checking modal dialog");
      try {
        const dialog = page.getByRole("dialog");
        if (await dialog.count() > 0) {
          reportHtml = await dialog.evaluate((el: Element) => el.outerHTML);
        } else {
          logger.debug("No modal dialog found, extracting main page HTML");
          reportHtml = await page.content();
        }
      } catch (e: unknown) {
        logger.error("Fallback extraction failed", { error: e instanceof Error ? e.message : String(e) });
      }
    }

    if (!reportHtml) {
      throw new Error("Failed to extract any HTML content for Visitor report");
    }

    return {
      success: true,
      reportType: "VISITOR",
      htmlContent: reportHtml,
    };
  } catch (error: unknown) {
    logger.error("Failed to fetch Visitor report", { error: error instanceof Error ? error.message : String(error) });
    return {
      success: false,
      reportType: "VISITOR",
      error: error instanceof Error ? error.message : "Unknown error fetching Visitor report",
    };
  }
}
