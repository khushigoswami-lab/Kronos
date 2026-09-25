import { Page, Frame } from "playwright";
import { config } from "../config";
import { logger } from "../utils/logger";
import { shortDelay, mediumDelay, longDelay } from "../utils/delays";

/** Strip optional "BNI " prefix and normalize for comparison. */
export function normalizeBniChapterName(name: string): string {
  return name.trim().replace(/^BNI\s+/i, "").toLowerCase();
}

export function bniChapterNamesMatch(
  a: string | null | undefined,
  b: string | null | undefined
): boolean {
  if (!a || !b) return false;
  return normalizeBniChapterName(a) === normalizeBniChapterName(b);
}

/** Prefer the third toolbar dropdown when country/region/chapter are shown. */
export function pickChapterDropdownIndex(dropdownCount: number): number {
  if (dropdownCount >= 3) return 2;
  if (dropdownCount > 0) return dropdownCount - 1;
  return 0;
}

function cleanUiText(text: string | null | undefined): string {
  return (text || "").replace(/[\u200b\u200c\u200d\ufeff]/g, "").trim();
}

/** UI field labels only — never chapter names. */
export function isStructuralScopeLabel(text: string | null | undefined): boolean {
  const t = cleanUiText(text);
  if (!t) return true;
  if (/^\d{1,2}\/\d{1,2}\/\d{4}$/.test(t)) return true;
  return /^(country|region|chapter|reports|please select|select|new)$/i.test(t);
}

export function readChapterFromToolbarValues(values: string[]): string | null {
  const cleaned = values.map((v) => cleanUiText(v)).filter(Boolean);
  if (cleaned.length === 0) return null;
  if (cleaned.length >= 3) {
    const slot = cleaned[2];
    if (slot && !isStructuralScopeLabel(slot)) return slot;
  }
  for (let i = cleaned.length - 1; i >= 0; i--) {
    if (!isStructuralScopeLabel(cleaned[i])) return cleaned[i];
  }
  return null;
}

export function findRequestedChapterInAvailable(
  requested: string,
  available: string[]
): string | null {
  const target = requested.trim();
  if (!target || available.length === 0) return null;
  return available.find((option) => bniChapterNamesMatch(option, target)) ?? null;
}

export function resolveRequestedChapterFromAvailable(
  requested: string,
  available: string[]
): string {
  const match = findRequestedChapterInAvailable(requested, available);
  if (!match) {
    throw new Error(
      `Requested chapter "${requested.trim()}" is not available to this BNI Connect account (available: ${JSON.stringify(available)})`
    );
  }
  return match;
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function chapterOptionPattern(chapterName: string, exact = true): RegExp {
  const trimmed = chapterName.trim();
  if (exact) {
    return new RegExp(`^${escapeRegex(trimmed)}$`, "i");
  }
  return new RegExp(escapeRegex(trimmed), "i");
}

type BrowserContext = Page | Frame;

function allContexts(page: Page): BrowserContext[] {
  return [page, ...page.frames().filter((frame) => frame !== page.mainFrame())];
}

function toolbarSelectLocator(ctx: BrowserContext) {
  return ctx.locator(
    '.MuiToolbar-root .MuiSelect-select, header .MuiSelect-select, [class*="topBar"] .MuiSelect-select, [class*="MuiSelect-select"], .MuiSelect-select, [role="combobox"], button[aria-haspopup="listbox"], select, [class*="MuiInputBase-input"][role="combobox"], [class*="MuiAutocomplete-input"]'
  );
}

function pageScopeDropdownLocator(ctx: BrowserContext) {
  return ctx.locator(
    '[role="combobox"], .MuiSelect-select, [class*="MuiSelect-select"], button[aria-haspopup="listbox"], select, [class*="MuiInputBase-root"] [role="button"], [class*="MuiAutocomplete-root"] input'
  );
}

function readToolbarValuesInDom(): string[] {
  const values: string[] = [];
  const seen = new Set<string>();

  const push = (raw: string | null | undefined) => {
    const text = (raw || "").trim();
    if (!text || seen.has(text.toLowerCase())) return;
    if (/^\d{1,2}\/\d{1,2}\/\d{4}$/.test(text)) return;
    seen.add(text.toLowerCase());
    values.push(text);
  };

  for (const el of Array.from(
    document.querySelectorAll(
      '.MuiSelect-select, [class*="MuiSelect-select"], [role="combobox"], button[aria-haspopup="listbox"], [class*="MuiInputBase-input"], [class*="MuiAutocomplete-input"], select'
    )
  )) {
    const input = el as HTMLInputElement;
    push(input.value || el.textContent);
  }
  if (values.length >= 2) return values;

  // Reports page filter bar: labels Country / Region / Chapter with adjacent controls.
  for (const label of ["Country", "Region", "Chapter"]) {
    const labelEls = Array.from(document.querySelectorAll("label, span, div, p")).filter(
      (el) => (el.textContent || "").trim().toLowerCase() === label.toLowerCase()
    );
    for (const labelEl of labelEls) {
      const container =
        labelEl.closest('[class*="MuiFormControl"], [class*="filter"], fieldset, section, div') ||
        labelEl.parentElement;
      if (!container) continue;
      for (const candidate of Array.from(
        container.querySelectorAll(
          '[role="combobox"], select, input, [class*="Select"], button[aria-haspopup="listbox"]'
        )
      )) {
        const input = candidate as HTMLInputElement;
        push(input.value || candidate.textContent);
      }
    }
  }
  if (values.length >= 2) return values;

  for (const select of Array.from(document.querySelectorAll("select"))) {
    const selected = select.options[select.selectedIndex];
    push(selected?.text);
  }

  return values;
}

/**
 * Read country/region/chapter labels from BNI Connect's top toolbar.
 */
export async function readToolbarDropdownValues(page: Page): Promise<string[]> {
  let best: string[] = [];

  for (const ctx of allContexts(page)) {
    try {
      const values = await ctx.evaluate(readToolbarValuesInDom);
      if (values.length > best.length) {
        best = values;
      }
    } catch {
      // Frame may be detached — skip.
    }
  }

  return best;
}

async function findToolbarContext(
  page: Page
): Promise<{ ctx: BrowserContext; values: string[] } | null> {
  let best: { ctx: BrowserContext; values: string[] } | null = null;

  for (const ctx of allContexts(page)) {
    try {
      const values = await ctx.evaluate(readToolbarValuesInDom);
      if (!best || values.length > best.values.length) {
        best = { ctx, values };
      }
      if (values.length >= 2) {
        return { ctx, values };
      }
    } catch {
      // Frame may be detached — skip.
    }
  }

  return best;
}

/** @deprecated Use readToolbarDropdownValues */
export async function readActiveBniConnectChapter(page: Page): Promise<string | null> {
  const values = await readToolbarDropdownValues(page);
  return values.length > 0 ? values[values.length - 1] : null;
}

async function dismissOpenDialogs(page: Page): Promise<void> {
  try {
    const dialog = page.locator(".MuiDialog-root, [role='dialog']");
    if (await dialog.isVisible({ timeout: 1000 }).catch(() => false)) {
      const closeBtn = page.getByRole("button", { name: /Close|Dismiss|Cancel/i });
      if (await closeBtn.isVisible({ timeout: 500 }).catch(() => false)) {
        await closeBtn.first().click().catch(() => {});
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

/** BNI Connect sometimes blocks the dashboard behind consent/update prompts. */
async function dismissBlockingOverlays(page: Page): Promise<void> {
  const buttonPatterns = [
    /^Update$/i,
    /I agree/i,
    /Accept/i,
    /Continue/i,
    /Got it/i,
    /^OK$/i,
    /Proceed/i,
  ];

  for (const pattern of buttonPatterns) {
    const btn = page.getByRole("button", { name: pattern }).first();
    if (await btn.isVisible({ timeout: 800 }).catch(() => false)) {
      logger.info("Dismissing BNI blocking overlay", { button: pattern.source });
      await btn.click().catch(() => {});
      await mediumDelay();
    }
  }

  for (const pattern of [/Update/i, /I agree/i, /Accept/i]) {
    const link = page.getByRole("link", { name: pattern }).first();
    if (await link.isVisible({ timeout: 500 }).catch(() => false)) {
      logger.info("Dismissing BNI blocking overlay link", { link: pattern.source });
      await link.click().catch(() => {});
      await mediumDelay();
    }
  }
}

async function clickChapterOption(ctx: BrowserContext, chapterName: string): Promise<boolean> {
  const exact = chapterOptionPattern(chapterName, true);
  const loose = chapterOptionPattern(chapterName, false);

  const optionLocators = [
    ctx.getByRole("option", { name: exact }),
    ctx.locator('[role="listbox"] li, .MuiMenu-list li, .MuiList-root li').filter({ hasText: exact }),
    ctx.getByRole("option", { name: loose }),
    ctx.locator('[role="listbox"] li, .MuiMenu-list li, .MuiList-root li').filter({ hasText: loose }),
    ctx.getByText(exact),
  ];

  for (const locator of optionLocators) {
    const target = locator.first();
    if (await target.isVisible({ timeout: 2000 }).catch(() => false)) {
      await target.click().catch(() => {});
      return true;
    }
  }

  return false;
}

async function listOpenMenuOptions(ctx: BrowserContext): Promise<string[]> {
  return ctx.evaluate(() =>
    Array.from(
      document.querySelectorAll(
        '[role="listbox"] [role="option"], [role="listbox"] li, .MuiMenu-list li, .MuiList-root li'
      )
    )
      .map((el) => (el.textContent || "").trim())
      .filter(Boolean)
  );
}

const REGION_OR_COUNTRY_LABEL =
  /india|country|region|ahmedabad|west|gujarat|please select|^select|^new$/i;

/** Parse breadcrumb chapter on /web/reports?tab=chapter (India → region → chapter). */
async function readReportsHeaderChapterName(page: Page): Promise<string | null> {
  return page.evaluate(() => {
    const skip =
      /india|ahmedabad|reports|region|chapter|country|west|new$|membership|summary|personal|absence|sponsor|visitor|training|roster|dues|vp report/i;
    const lines = (document.body.innerText || "")
      .split(/\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    const indiaIdx = lines.findIndex((l) => /^india$/i.test(l));
    if (indiaIdx < 0) return null;
    for (let i = indiaIdx + 1; i < Math.min(indiaIdx + 6, lines.length); i++) {
      const line = lines[i];
      if (!line || skip.test(line)) continue;
      if (/^\d{1,2}\/\d{1,2}\/\d{4}$/.test(line)) continue;
      if (line.length > 48) continue;
      return line;
    }
    return null;
  });
}

async function openReportsChapterPicker(page: Page, visibleChapter: string | null): Promise<void> {
  if (visibleChapter) {
    const breadcrumb = page.getByText(chapterOptionPattern(visibleChapter, true)).first();
    if (await breadcrumb.isVisible({ timeout: 2500 }).catch(() => false)) {
      await breadcrumb.click({ force: true }).catch(() => {});
      await shortDelay();
      return;
    }
  }

  const chapterLabels = page.getByText(/^Chapter$/i);
  const labelCount = await chapterLabels.count();
  for (let i = 0; i < labelCount; i++) {
    const label = chapterLabels.nth(i);
    const container = label.locator("xpath=ancestor::*[self::div or self::label or self::section][1]");
    const candidates = container.locator(
      "div, button, span, input, p, [role='button'], [tabindex]"
    );
    const candidateCount = await candidates.count();
    for (let j = candidateCount - 1; j >= 0; j--) {
      const candidate = candidates.nth(j);
      const text = ((await candidate.textContent().catch(() => "")) || "").trim();
      if (!text || /^Chapter$/i.test(text)) continue;
      if (REGION_OR_COUNTRY_LABEL.test(text)) continue;
      if (await candidate.isVisible({ timeout: 400 }).catch(() => false)) {
        await candidate.click({ force: true }).catch(() => {});
        await shortDelay();
        return;
      }
    }
    // Empty Chapter control (zero-width placeholder) — click the label row itself
    if (await label.isVisible({ timeout: 400 }).catch(() => false)) {
      await label.click({ force: true }).catch(() => {});
      await shortDelay();
      return;
    }
  }
}

/**
 * Chapter Reports header: India | Ahmedabad West | Poseidon (third dropdown),
 * or plain-text breadcrumb + Region/Chapter rows (no MUI combobox in DOM).
 */
async function locateReportsChapterDropdown(page: Page) {
  const controls = page.locator('.MuiSelect-select, [role="combobox"], button[aria-haspopup="listbox"]');
  const count = await controls.count();
  if (count === 0) return null;

  let indiaIndex = -1;
  for (let i = 0; i < count; i++) {
    const text = ((await controls.nth(i).textContent().catch(() => "")) || "").trim();
    if (/^india$/i.test(text)) {
      indiaIndex = i;
      break;
    }
  }

  if (indiaIndex >= 0 && count >= indiaIndex + 3) {
    return controls.nth(indiaIndex + 2);
  }

  for (let i = count - 1; i >= 0; i--) {
    const text = ((await controls.nth(i).textContent().catch(() => "")) || "").trim();
    if (!text || REGION_OR_COUNTRY_LABEL.test(text)) continue;
    return controls.nth(i);
  }

  return controls.nth(count - 1);
}

async function trySelectChapterViaReportsHeaderBar(
  page: Page,
  chapterName: string
): Promise<boolean> {
  if (!page.url().includes("/web/reports")) {
    return false;
  }

  await dismissBlockingOverlays(page);

  const headerChapter = await readReportsHeaderChapterName(page);
  if (headerChapter && bniChapterNamesMatch(headerChapter, chapterName)) {
    logger.info("BNI Connect chapter already selected on Reports header breadcrumb", {
      chapterName,
      headerChapter,
    });
    return true;
  }

  const muiControl = await locateReportsChapterDropdown(page);
  if (muiControl && (await muiControl.count()) > 0) {
    const before = ((await muiControl.textContent().catch(() => "")) || "").trim();
    if (!bniChapterNamesMatch(before, chapterName)) {
      await muiControl.scrollIntoViewIfNeeded().catch(() => {});
      await muiControl.click({ force: true }).catch(() => {});
      await shortDelay();
      if (await clickChapterOption(page, chapterName)) {
        await page.waitForLoadState("networkidle").catch(() => {});
        await longDelay();
      } else {
        await page.keyboard.press("Escape").catch(() => {});
      }
    }
  } else {
    await openReportsChapterPicker(page, headerChapter);
    await shortDelay();
    const available = await listOpenMenuOptions(page);
    const matched =
      findRequestedChapterInAvailable(chapterName, available) || chapterName;
    if (available.length > 0 && !findRequestedChapterInAvailable(chapterName, available)) {
      logger.debug("Opened menu does not list requested chapter; closing", {
        chapterName,
        available: available.slice(0, 12),
      });
      await page.keyboard.press("Escape").catch(() => {});
      return false;
    }
    if (!(await clickChapterOption(page, matched))) {
      // BNI sometimes renders options as plain divs in a popover, not role=option
      const loose = page.getByText(chapterOptionPattern(matched, true)).first();
      if (await loose.isVisible({ timeout: 2500 }).catch(() => false)) {
        await loose.click().catch(() => {});
      } else {
        await page.keyboard.press("Escape").catch(() => {});
        return false;
      }
    }
    await page.waitForLoadState("networkidle").catch(() => {});
    await longDelay();
  }

  const afterHeader = await readReportsHeaderChapterName(page);
  if (bniChapterNamesMatch(afterHeader, chapterName)) {
    logger.info("BNI Connect chapter switched via Reports header", {
      chapterName,
      from: headerChapter,
      to: afterHeader,
    });
    return true;
  }

  const toolbar = await readToolbarDropdownValues(page);
  const chapter = readChapterFromToolbarValues(toolbar);
  return bniChapterNamesMatch(chapter, chapterName);
}

async function trySelectChapterViaNativeSelect(
  page: Page,
  chapterName: string
): Promise<boolean> {
  for (const ctx of allContexts(page)) {
    const changed = await ctx
      .evaluate((name) => {
        const norm = (value: string) => value.trim().replace(/^BNI\s+/i, "").toLowerCase();
        const target = norm(name);

        for (const select of Array.from(document.querySelectorAll("select"))) {
          for (const option of Array.from(select.options)) {
            if (norm(option.text) === target || norm(option.value) === target) {
              if (select.value !== option.value) {
                select.value = option.value;
                select.dispatchEvent(new Event("change", { bubbles: true }));
                select.dispatchEvent(new Event("input", { bubbles: true }));
              }
              return true;
            }
          }
        }
        return false;
      }, chapterName)
      .catch(() => false);

    if (changed) {
      await page.waitForLoadState("domcontentloaded").catch(() => {});
      await longDelay();
      return true;
    }
  }

  return false;
}

async function trySelectChapterViaDropdown(
  ctx: BrowserContext,
  page: Page,
  dropdownIndex: number,
  chapterName: string
): Promise<boolean> {
  const displays = toolbarSelectLocator(ctx);
  const count = await displays.count();
  if (dropdownIndex < 0 || dropdownIndex >= count) {
    return false;
  }

  const display = displays.nth(dropdownIndex);
  if (!(await display.isVisible({ timeout: 3000 }).catch(() => false))) {
    return false;
  }

  await display.scrollIntoViewIfNeeded().catch(() => {});
  await display.click({ force: true }).catch(() => {});
  await shortDelay();

  const menuOptions = await listOpenMenuOptions(ctx);
  const hasTarget = menuOptions.some((option) => bniChapterNamesMatch(option, chapterName));
  if (!hasTarget) {
    logger.debug("Chapter not in opened dropdown", {
      dropdownIndex,
      chapterName,
      menuOptions: menuOptions.slice(0, 12),
    });
    await page.keyboard.press("Escape").catch(() => {});
    return false;
  }

  const clicked = await clickChapterOption(ctx, chapterName);
  if (!clicked) {
    await page.keyboard.press("Escape").catch(() => {});
    return false;
  }

  await page.waitForLoadState("domcontentloaded").catch(() => {});
  await page.waitForLoadState("networkidle").catch(() => {});
  await longDelay();
  return true;
}

/** Try every visible dropdown on the page (Reports filter bar, not just top toolbar). */
async function trySelectChapterViaAnyPageDropdown(
  page: Page,
  chapterName: string
): Promise<boolean> {
  for (const ctx of allContexts(page)) {
    const count = await pageScopeDropdownLocator(ctx).count();
    if (count === 0) continue;

    const indices = [
      ...Array.from({ length: count }, (_, i) => count - 1 - i),
      ...Array.from({ length: count }, (_, i) => i),
    ];
    const seen = new Set<number>();

    for (const index of indices) {
      if (seen.has(index)) continue;
      seen.add(index);

      const selected = await trySelectChapterViaDropdown(ctx, page, index, chapterName);
      if (!selected) continue;

      const afterValues = await readToolbarDropdownValues(page);
      const after = readChapterFromToolbarValues(afterValues);
      if (bniChapterNamesMatch(after, chapterName)) {
        logger.info("BNI Connect chapter switched via page dropdown", {
          chapterName,
          dropdownIndex: index,
          toolbar: afterValues,
        });
        return true;
      }

      // Toolbar read may stay empty even after a successful MUI selection — confirm
      // the target name appears in an open/closed control on the page.
      const visible = await ctx
        .getByText(chapterOptionPattern(chapterName, true))
        .first()
        .isVisible({ timeout: 1500 })
        .catch(() => false);
      if (visible) {
        logger.info("BNI Connect chapter appears selected on page", { chapterName, dropdownIndex: index });
        return true;
      }
    }
  }

  return false;
}

async function pageLooksLikeChapterReports(page: Page): Promise<boolean> {
  return page
    .getByRole("textbox", { name: /search reports/i })
    .or(page.getByPlaceholder(/search reports/i))
    .or(
      page.locator(
        'input[aria-label*="Search Reports" i], input[placeholder*="Search Reports" i], input[name*="search" i]'
      )
    )
    .first()
    .isVisible({ timeout: 2000 })
    .catch(() => false);
}

interface ChapterSelectOptions {
  /** When true, never navigate away from the current page (e.g. Chapter Reports). */
  stayOnCurrentPage?: boolean;
}

async function waitForToolbar(
  page: Page,
  maxAttempts = 10,
  options: ChapterSelectOptions = {}
): Promise<string[]> {
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    await dismissBlockingOverlays(page);

    // Country/Region/Chapter selectors live on Chapter Reports, not /web/dashboard.
    if (!options.stayOnCurrentPage) {
      if (attempt === 1 && !(await pageLooksLikeChapterReports(page))) {
        await ensureOnDashboardWithToolbar(page);
      }
    } else if (attempt > 1) {
      await page
        .waitForSelector(
          '.MuiSelect-select, [class*="MuiSelect-select"], [role="combobox"], select, button[aria-haspopup="listbox"]',
          { timeout: 15000 }
        )
        .catch(() => {});
      await mediumDelay();
    }

    if (options.stayOnCurrentPage && attempt === 1) {
      await page
        .waitForSelector(
          '.MuiSelect-select, [class*="MuiSelect-select"], [role="combobox"], select, button[aria-haspopup="listbox"]',
          { timeout: 20000 }
        )
        .catch(() => {});
      await mediumDelay();
    }

    const found = await findToolbarContext(page);
    if (found && found.values.length >= 2) {
      return found.values;
    }

    const headerSnippet = await page
      .evaluate(() => {
        const header =
          document.querySelector(".MuiToolbar-root") ||
          document.querySelector("header") ||
          document.querySelector("nav");
        return (header?.textContent || document.body?.textContent || "").trim().slice(0, 160);
      })
      .catch(() => "");

    if (/India/i.test(headerSnippet)) {
      await mediumDelay();
      const retry = await readToolbarDropdownValues(page);
      if (retry.length >= 2) {
        return retry;
      }
    }

    logger.warn("BNI toolbar not ready yet", {
      attempt,
      url: page.url(),
      headerSnippet,
      frameCount: page.frames().length,
    });
    await longDelay();
  }

  return [];
}

async function ensureOnDashboardWithToolbar(page: Page): Promise<void> {
  if (await pageLooksLikeChapterReports(page)) {
    await page
      .waitForSelector(
        '.MuiSelect-select, [class*="MuiSelect-select"], [role="combobox"], select, button[aria-haspopup="listbox"]',
        { timeout: 25000 }
      )
      .catch(() => {});
    return;
  }

  let baseUrl = config.bni.baseUrl || "https://www.bniconnectglobal.com";
  try {
    const currentUrl = page.url();
    if (currentUrl && currentUrl.startsWith("http")) {
      baseUrl = new URL(currentUrl).origin;
    }
  } catch {}

  await page
    .goto(`${baseUrl}/web/dashboard`, {
      waitUntil: "networkidle",
      timeout: 45000,
    })
    .catch((err) => {
      logger.warn("Navigate to dashboard before chapter select failed", {
        error: err instanceof Error ? err.message : String(err),
      });
    });
  await mediumDelay();

  await page
    .waitForSelector(
      '.MuiSelect-select, [class*="MuiSelect-select"], [role="combobox"], select, button[aria-haspopup="listbox"]',
      { timeout: 25000 }
    )
    .catch(() => {});
}

/**
 * Ensure BNI Connect's chapter scope matches the job chapter.
 * Dynamically selects the requested chapter and verifies it before returning.
 */
export async function ensureBniConnectChapterSelected(
  page: Page,
  chapterName: string,
  options: ChapterSelectOptions = {}
): Promise<void> {
  const target = chapterName.trim();
  if (!target) {
    throw new Error("Chapter name is required for BNI Connect chapter selection");
  }

  await dismissOpenDialogs(page);
  await dismissBlockingOverlays(page);

  // On Chapter Reports, prefer the breadcrumb/Chapter-row picker (often no MUI toolbar).
  if (page.url().includes("/web/reports")) {
    if (await trySelectChapterViaReportsHeaderBar(page, target)) {
      await assertChapterActive(page, target);
      return;
    }
  }

  const toolbarWaitAttempts = options.stayOnCurrentPage ? 2 : 10;
  const toolbarValues = await waitForToolbar(page, toolbarWaitAttempts, options);
  const current = readChapterFromToolbarValues(toolbarValues);
  if (bniChapterNamesMatch(current, target)) {
    logger.info("BNI Connect chapter already selected", {
      chapterName: target,
      current,
      toolbar: toolbarValues,
    });
    await assertChapterActive(page, target);
    return;
  }

  logger.info("Switching BNI Connect chapter", {
    from: current,
    to: target,
    toolbar: toolbarValues,
    url: page.url(),
  });

  if (await trySelectChapterViaReportsHeaderBar(page, target)) {
    await assertChapterActive(page, target);
    return;
  }

  if (await trySelectChapterViaNativeSelect(page, target)) {
    const afterValues = await readToolbarDropdownValues(page);
    const after = readChapterFromToolbarValues(afterValues);
    if (bniChapterNamesMatch(after, target)) {
      logger.info("BNI Connect chapter switched via native select", {
        chapterName: target,
        toolbar: afterValues,
      });
      await assertChapterActive(page, target);
      return;
    }
  }

  if (await trySelectChapterViaAnyPageDropdown(page, target)) {
    await assertChapterActive(page, target);
    return;
  }

  const toolbarCtx = await findToolbarContext(page);
  if (!toolbarCtx || (await toolbarSelectLocator(toolbarCtx.ctx).count()) === 0) {
    const header = await readReportsHeaderChapterName(page);
    throw new Error(
      `Could not select BNI Connect chapter "${target}" (current: "${cleanUiText(header) || current || "unknown"}", toolbar: ${JSON.stringify(toolbarValues)}, url: ${page.url()})`
    );
  }

  const { ctx } = toolbarCtx;
  const dropdownCount = await toolbarSelectLocator(ctx).count();
  const preferredIndex = pickChapterDropdownIndex(dropdownCount);
  const indicesToTry = [
    preferredIndex,
    ...Array.from({ length: dropdownCount }, (_, i) => i).filter((i) => i !== preferredIndex).reverse(),
  ];

  for (const index of indicesToTry) {
    // Open dropdown and only click if the requested chapter is in THIS menu
    const display = toolbarSelectLocator(ctx).nth(index);
    if (!(await display.isVisible({ timeout: 2000 }).catch(() => false))) continue;
    await display.click({ force: true }).catch(() => {});
    await shortDelay();
    const available = await listOpenMenuOptions(ctx);
    const matched = findRequestedChapterInAvailable(target, available);
    if (!matched) {
      await page.keyboard.press("Escape").catch(() => {});
      continue;
    }
    const selected = await trySelectChapterViaDropdown(ctx, page, index, matched);
    if (!selected) continue;
    const afterValues = await readToolbarDropdownValues(page);
    const after = readChapterFromToolbarValues(afterValues);
    if (bniChapterNamesMatch(after, matched)) {
      logger.info("BNI Connect chapter switched successfully", {
        chapterName: matched,
        dropdownIndex: index,
        toolbar: afterValues,
      });
      await assertChapterActive(page, target);
      return;
    }
  }

  const stillValues = await readToolbarDropdownValues(page);
  const stillOn = readChapterFromToolbarValues(stillValues);
  throw new Error(
    `Could not select BNI Connect chapter "${target}" (current: "${stillOn ?? "unknown"}", toolbar: ${JSON.stringify(stillValues)}, url: ${page.url()})`
  );
}

async function assertChapterActive(page: Page, chapterName: string): Promise<void> {
  const header = cleanUiText(await readReportsHeaderChapterName(page));
  const toolbar = readChapterFromToolbarValues(await readToolbarDropdownValues(page));
  const active = header || toolbar;
  if (bniChapterNamesMatch(active, chapterName)) {
    logger.info("BNI Connect chapter verified active", { chapterName, active });
    return;
  }
  // Visible text fallback (Reports breadcrumb)
  const visible = await page
    .getByText(chapterOptionPattern(chapterName, true))
    .first()
    .isVisible({ timeout: 2000 })
    .catch(() => false);
  if (visible) {
    logger.info("BNI Connect chapter verified via visible label", { chapterName });
    return;
  }
  throw new Error(
    `BNI Connect active chapter "${active ?? "unknown"}" does not match requested "${chapterName}" — refusing to fetch`
  );
}
