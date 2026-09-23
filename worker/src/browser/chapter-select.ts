import { Page } from "playwright";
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

function toolbarSelectLocator(page: Page) {
  return page.locator(
    '.MuiToolbar-root .MuiSelect-select, header .MuiSelect-select, [class*="topBar"] .MuiSelect-select, .MuiSelect-select, [role="combobox"]'
  );
}

/**
 * Read country/region/chapter labels from BNI Connect's top toolbar.
 */
export async function readToolbarDropdownValues(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const values: string[] = [];

    for (const el of Array.from(document.querySelectorAll(".MuiSelect-select"))) {
      const text = (el.textContent || "").trim();
      if (text) values.push(text);
    }
    if (values.length >= 3) return values;

    for (const el of Array.from(document.querySelectorAll('[role="combobox"]'))) {
      const text = (el.textContent || "").trim();
      if (text) values.push(text);
    }
    if (values.length > 0) return values;

    for (const select of Array.from(document.querySelectorAll("select"))) {
      const selected = select.options[select.selectedIndex];
      const text = selected?.text?.trim();
      if (text) values.push(text);
    }

    return values;
  });
}

/** @deprecated Use readToolbarDropdownValues */
export async function readActiveBniConnectChapter(page: Page): Promise<string | null> {
  const values = await readToolbarDropdownValues(page);
  return values.length > 0 ? values[values.length - 1] : null;
}

async function dismissOpenDialogs(page: Page): Promise<void> {
  try {
    const dialog = page.locator(".MuiDialog-root");
    if (await dialog.isVisible({ timeout: 1000 }).catch(() => false)) {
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

async function clickChapterOption(page: Page, chapterName: string): Promise<boolean> {
  const exact = chapterOptionPattern(chapterName, true);
  const loose = chapterOptionPattern(chapterName, false);

  const optionLocators = [
    page.getByRole("option", { name: exact }),
    page.locator('[role="listbox"] li, .MuiMenu-list li, .MuiList-root li').filter({ hasText: exact }),
    page.getByRole("option", { name: loose }),
    page.locator('[role="listbox"] li, .MuiMenu-list li, .MuiList-root li').filter({ hasText: loose }),
    page.getByText(exact),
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

async function listOpenMenuOptions(page: Page): Promise<string[]> {
  return page.evaluate(() =>
    Array.from(
      document.querySelectorAll(
        '[role="listbox"] [role="option"], [role="listbox"] li, .MuiMenu-list li, .MuiList-root li'
      )
    )
      .map((el) => (el.textContent || "").trim())
      .filter(Boolean)
  );
}

async function trySelectChapterViaNativeSelect(page: Page, chapterName: string): Promise<boolean> {
  const changed = await page.evaluate((name) => {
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
  }, chapterName);

  if (!changed) {
    return false;
  }

  await page.waitForLoadState("domcontentloaded").catch(() => {});
  await longDelay();
  return true;
}

async function trySelectChapterViaDropdown(
  page: Page,
  dropdownIndex: number,
  chapterName: string
): Promise<boolean> {
  const displays = toolbarSelectLocator(page);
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

  const menuOptions = await listOpenMenuOptions(page);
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

  const clicked = await clickChapterOption(page, chapterName);
  if (!clicked) {
    await page.keyboard.press("Escape").catch(() => {});
    return false;
  }

  await page.waitForLoadState("domcontentloaded").catch(() => {});
  await page.waitForLoadState("networkidle").catch(() => {});
  await longDelay();
  return true;
}

async function waitForToolbar(page: Page, maxAttempts = 8): Promise<string[]> {
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    await ensureOnDashboardWithToolbar(page);

    const values = await readToolbarDropdownValues(page);
    if (values.length >= 2) {
      return values;
    }

    const headerSnippet = await page
      .evaluate(() => {
        const header =
          document.querySelector(".MuiToolbar-root") ||
          document.querySelector("header") ||
          document.querySelector("nav");
        return (header?.textContent || "").trim().slice(0, 120);
      })
      .catch(() => "");

    if (/India/i.test(headerSnippet)) {
      await mediumDelay();
      const retry = await readToolbarDropdownValues(page);
      if (retry.length >= 2) {
        return retry;
      }
    }

    logger.warn("BNI toolbar not ready yet", { attempt, headerSnippet });
    await longDelay();
  }

  return [];
}

async function ensureOnDashboardWithToolbar(page: Page): Promise<void> {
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
      timeout: 30000,
    })
    .catch((err) => {
      logger.warn("Navigate to dashboard before chapter select failed", {
        error: err instanceof Error ? err.message : String(err),
      });
    });
  await mediumDelay();

  await page
    .waitForSelector('.MuiSelect-select, [role="combobox"], select', {
      timeout: 20000,
    })
    .catch(() => {});
}

function readChapterFromToolbar(values: string[]): string | null {
  if (values.length === 0) return null;
  return values[values.length - 1];
}

/**
 * Ensure BNI Connect's top chapter dropdown matches the job chapter.
 * Required when multiple app chapters share one BNI login — otherwise reports
 * stay scoped to the last-used chapter (e.g. Ganicus instead of Poseidon).
 */
export async function ensureBniConnectChapterSelected(
  page: Page,
  chapterName: string
): Promise<void> {
  const target = chapterName.trim();
  if (!target) {
    throw new Error("Chapter name is required for BNI Connect chapter selection");
  }

  await dismissOpenDialogs(page);
  const toolbarValues = await waitForToolbar(page);
  const current = readChapterFromToolbar(toolbarValues);
  if (bniChapterNamesMatch(current, target)) {
    logger.info("BNI Connect chapter already selected", {
      chapterName: target,
      current,
      toolbar: toolbarValues,
    });
    return;
  }

  logger.info("Switching BNI Connect chapter", {
    from: current,
    to: target,
    toolbar: toolbarValues,
  });

  if (await trySelectChapterViaNativeSelect(page, target)) {
    const afterValues = await readToolbarDropdownValues(page);
    const after = readChapterFromToolbar(afterValues);
    if (bniChapterNamesMatch(after, target)) {
      logger.info("BNI Connect chapter switched via native select", {
        chapterName: target,
        toolbar: afterValues,
      });
      return;
    }
  }

  const dropdownCount = await toolbarSelectLocator(page).count();
  const preferredIndex = pickChapterDropdownIndex(dropdownCount);
  const indicesToTry = [
    preferredIndex,
    ...Array.from({ length: dropdownCount }, (_, i) => i).filter((i) => i !== preferredIndex).reverse(),
  ];

  for (const index of indicesToTry) {
    const selected = await trySelectChapterViaDropdown(page, index, target);
    if (!selected) {
      continue;
    }

    const afterValues = await readToolbarDropdownValues(page);
    const after = readChapterFromToolbar(afterValues);
    if (bniChapterNamesMatch(after, target)) {
      logger.info("BNI Connect chapter switched successfully", {
        chapterName: target,
        dropdownIndex: index,
        toolbar: afterValues,
      });
      return;
    }
  }

  const stillValues = await readToolbarDropdownValues(page);
  const stillOn = readChapterFromToolbar(stillValues);
  throw new Error(
    `Could not select BNI Connect chapter "${target}" (current: "${stillOn ?? "unknown"}", toolbar: ${JSON.stringify(stillValues)})`
  );
}
