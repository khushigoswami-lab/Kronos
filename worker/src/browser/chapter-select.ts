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

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Read the active chapter from BNI Connect's top toolbar dropdowns.
 * Country/region/chapter appear as three consecutive comboboxes; chapter is last.
 */
export async function readActiveBniConnectChapter(page: Page): Promise<string | null> {
  return page.evaluate(() => {
    const combos = Array.from(document.querySelectorAll('[role="combobox"]'))
      .map((el) => (el.textContent || "").trim())
      .filter(Boolean);

    if (combos.length >= 3) {
      return combos[combos.length - 1];
    }

    const selects = Array.from(document.querySelectorAll("select"));
    if (selects.length >= 3) {
      const last = selects[selects.length - 1];
      const selected = last.options[last.selectedIndex];
      return selected?.text?.trim() || null;
    }

    return combos.length > 0 ? combos[combos.length - 1] : null;
  });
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
  const pattern = new RegExp(`^${escapeRegex(chapterName.trim())}$`, "i");

  const roleOption = page.getByRole("option", { name: pattern }).first();
  if (await roleOption.isVisible({ timeout: 2500 }).catch(() => false)) {
    await roleOption.click().catch(() => {});
    return true;
  }

  const listItem = page
    .locator('[role="listbox"] li, .MuiMenu-list li, .MuiList-root li')
    .filter({ hasText: pattern })
    .first();
  if (await listItem.isVisible({ timeout: 1500 }).catch(() => false)) {
    await listItem.click().catch(() => {});
    return true;
  }

  return false;
}

async function trySelectChapterViaCombobox(
  page: Page,
  comboboxIndex: number,
  chapterName: string
): Promise<boolean> {
  const combos = page.locator('[role="combobox"]');
  const count = await combos.count();
  if (comboboxIndex < 0 || comboboxIndex >= count) {
    return false;
  }

  const combo = combos.nth(comboboxIndex);
  if (!(await combo.isVisible({ timeout: 2000 }).catch(() => false))) {
    return false;
  }

  await combo.click().catch(() => {});
  await shortDelay();

  const clicked = await clickChapterOption(page, chapterName);
  if (!clicked) {
    await page.keyboard.press("Escape").catch(() => {});
    return false;
  }

  await page.waitForLoadState("domcontentloaded").catch(() => {});
  await longDelay();
  return true;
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

async function ensureOnDashboardWithToolbar(page: Page): Promise<void> {
  let comboCount = await page.locator('[role="combobox"]').count();
  if (comboCount > 0) {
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
      waitUntil: "domcontentloaded",
      timeout: 15000,
    })
    .catch((err) => {
      logger.warn("Navigate to dashboard before chapter select failed", {
        error: err instanceof Error ? err.message : String(err),
      });
    });
  await mediumDelay();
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
  await ensureOnDashboardWithToolbar(page);

  const current = await readActiveBniConnectChapter(page);
  if (bniChapterNamesMatch(current, target)) {
    logger.info("BNI Connect chapter already selected", {
      chapterName: target,
      current,
    });
    return;
  }

  logger.info("Switching BNI Connect chapter", { from: current, to: target });

  const comboCount = await page.locator('[role="combobox"]').count();
  for (let i = comboCount - 1; i >= 0; i--) {
    const selected = await trySelectChapterViaCombobox(page, i, target);
    if (!selected) {
      continue;
    }

    const after = await readActiveBniConnectChapter(page);
    if (bniChapterNamesMatch(after, target)) {
      logger.info("BNI Connect chapter switched successfully", {
        chapterName: target,
        previous: current,
      });
      return;
    }
  }

  if (await trySelectChapterViaNativeSelect(page, target)) {
    const after = await readActiveBniConnectChapter(page);
    if (bniChapterNamesMatch(after, target)) {
      logger.info("BNI Connect chapter switched via native select", {
        chapterName: target,
        previous: current,
      });
      return;
    }
  }

  const stillOn = await readActiveBniConnectChapter(page);
  throw new Error(
    `Could not select BNI Connect chapter "${target}" (current: "${stillOn ?? "unknown"}")`
  );
}
