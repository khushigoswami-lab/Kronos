import { Page } from "playwright";
import { config } from "../config";
import { logger } from "../utils/logger";
import { shortDelay, mediumDelay, longDelay } from "../utils/delays";

export type LoginFailureKind = "AUTH" | "TRANSIENT";

export interface LoginResult {
  success: boolean;
  error?: string;
  failureKind?: LoginFailureKind;
}

const TRANSIENT_LOGIN_ERROR_RE =
  /maintenance|unavailable|timeout|timed out|502|503|504|encountered an error|try again later|temporarily/i;

/** True when BNI Connect sidebar icons are rendered (not login/error shell). */
export async function pageHasBniSidebar(page: Page): Promise<boolean> {
  const count = await page.locator("li").count().catch(() => 0);
  return count >= 5;
}

/** BNI Connect generic failure screen after a broken session/navigation. */
export async function pageShowsBniError(page: Page): Promise<boolean> {
  return page
    .getByText(/We have encountered an error/i)
    .isVisible({ timeout: 1500 })
    .catch(() => false);
}

/**
 * BNI Connect forces a GDPR/privacy review (`?prompt=gdpr`) after login.
 * Closing the intro dialog is not enough — required Yes/No fields must be
 * filled and the page-level Update button clicked or every later navigation
 * lands on "We have encountered an error".
 */
export async function acceptBniPrivacySettingsIfPresent(page: Page): Promise<boolean> {
  const url = page.url();
  const onPrivacyPage =
    url.includes("prompt=gdpr") ||
    url.includes("/privacy") ||
    (await page
      .getByText(/protect your personal information|privacy settings|made a few changes/i)
      .first()
      .isVisible({ timeout: 2500 })
      .catch(() => false));

  if (!onPrivacyPage) {
    return false;
  }

  logger.info("BNI privacy settings page detected — completing required fields");

  // Close the informational dialog first; the real submit is the page Update button.
  const closeBtn = page.getByRole("button", { name: /^Close$/i }).first();
  if (await closeBtn.isVisible({ timeout: 1500 }).catch(() => false)) {
    await closeBtn.click().catch(() => {});
    await mediumDelay();
  }

  const unsetSelects = page.locator(
    '.MuiSelect-select, [role="combobox"], [class*="MuiSelect-select"]'
  );
  const selectCount = await unsetSelects.count();
  for (let i = 0; i < selectCount; i++) {
    const control = unsetSelects.nth(i);
    const label = ((await control.textContent().catch(() => "")) || "").trim();
    if (!/please select/i.test(label)) continue;

    await control.click({ force: true }).catch(() => {});
    await shortDelay();
    const noOption = page.getByRole("option", { name: /^No$/i }).first();
    if (await noOption.isVisible({ timeout: 2000 }).catch(() => false)) {
      await noOption.click().catch(() => {});
    } else {
      await page.getByText(/^No$/i).first().click().catch(() => {});
    }
    await shortDelay();
  }

  const updateBtn = page.getByRole("button", { name: /^Update$/i }).last();
  if (await updateBtn.isVisible({ timeout: 3000 }).catch(() => false)) {
    await updateBtn.scrollIntoViewIfNeeded().catch(() => {});
    await updateBtn.click().catch(() => {});
    await page.waitForLoadState("networkidle").catch(() => {});
    await longDelay();
    logger.info("BNI privacy settings submitted", { url: page.url() });
    return true;
  }

  logger.warn("BNI privacy page visible but Update button not found", { url: page.url() });
  return false;
}

/** Navigate to dashboard only when the current page is not a usable BNI shell. */
export async function ensureBniDashboardReady(page: Page): Promise<void> {
  await acceptBniPrivacySettingsIfPresent(page);

  if ((await pageHasBniSidebar(page)) && !(await pageShowsBniError(page))) {
    logger.debug("BNI dashboard already ready — skipping hard reload");
    return;
  }

  let baseUrl = config.bni.baseUrl || "https://www.bniconnectglobal.com";
  try {
    const currentUrl = page.url();
    if (currentUrl.startsWith("http")) {
      baseUrl = new URL(currentUrl).origin;
    }
  } catch {}

  await page
    .goto(`${baseUrl}/web/dashboard`, {
      waitUntil: "networkidle",
      timeout: 30000,
    })
    .catch((err) => {
      logger.warn("Dashboard navigation warning", {
        error: err instanceof Error ? err.message : String(err),
      });
    });
  await longDelay();

  if (await pageShowsBniError(page)) {
    logger.warn("BNI error page after dashboard navigation — retrying without reload");
    await acceptBniPrivacySettingsIfPresent(page);
  }
}

export async function loginToBniConnect(
  page: Page,
  username: string,
  password: string
): Promise<LoginResult> {
  try {
    logger.info("Navigating to BNI login page");

    await page.goto(config.bni.loginUrl, {
      waitUntil: "networkidle",
      timeout: 30000,
    });

    // Human-like delay after page load
    await longDelay();

    // Wait for login form to be visible
    await page.waitForSelector('input[name="username"], input[type="text"], input[type="email"]', {
      timeout: 15000,
    });

    logger.debug("Login form found, filling credentials");

    // ================================================
    // SELECTORS FROM CODEGEN & FALLBACKS
    // ================================================

    // Fill username
    const usernameField = page.locator('input[name="username"], input[type="text"], input[type="email"]').first();
    await usernameField.click();
    await shortDelay();
    await usernameField.fill(username);

    // Human-like delay between fields
    await mediumDelay();

    // Fill password (use direct password input locator)
    const passwordField = page.locator('input[name="password"], input[type="password"]').first();
    await passwordField.click();
    await shortDelay();
    await passwordField.fill(password);

    // Human-like delay before clicking login
    await mediumDelay();

    logger.debug("Credentials filled, clicking Sign In button");

    // Click Sign In button
    const submitBtn = page.locator('button[type="submit"], button:has-text("Sign In"), button:has-text("Sign-in")').first();
    await submitBtn.click();

    // Wait for navigation to dashboard or error indication
    let timedOutWaitingForLogin = false;
    try {
      await Promise.race([
        page.waitForURL((url) => url.pathname.includes("/dashboard") || (!url.pathname.includes("/login") && !url.pathname.endsWith("/login/")), { timeout: 25000 }),
        page.waitForSelector('.error, .alert, [class*="error"], [class*="alert"]', { timeout: 15000 }),
      ]);
    } catch {
      // Timeout waiting for navigation or error selector
      timedOutWaitingForLogin = true;
    }

    // Check if still on login page
    const currentUrl = page.url();
    if (currentUrl.includes("/login")) {
      if (await pageShowsBniError(page)) {
        return {
          success: false,
          error: "BNI Connect error page on login",
          failureKind: "TRANSIENT",
        };
      }
      // Look for error messages
      const errorElement = await page.$(".error, .alert, [class*='error'], [class*='alert']");
      if (errorElement) {
        const errorText = (await errorElement.textContent())?.trim();
        if (errorText) {
          return {
            success: false,
            error: errorText,
            failureKind: TRANSIENT_LOGIN_ERROR_RE.test(errorText) ? "TRANSIENT" : "AUTH",
          };
        }
        return { success: false, error: "Login failed - invalid credentials", failureKind: "AUTH" };
      }
      if (timedOutWaitingForLogin) {
        return {
          success: false,
          error: "Login failed - timed out on login page",
          failureKind: "TRANSIENT",
        };
      }
      return { success: false, error: "Login failed - still on login page", failureKind: "AUTH" };
    }

    // Human-like delay after login
    await longDelay();

    // Verify we're on dashboard or authenticated area
    const postLoginUrl = page.url();
    if (postLoginUrl.includes("/dashboard") || !postLoginUrl.includes("/login")) {
      logger.info("Login successful", { url: postLoginUrl });

      await ensureBniDashboardReady(page);

      return { success: true };
    }

    return { success: false, error: "Login failed - unexpected page", failureKind: "TRANSIENT" };
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    logger.error("Login failed", { error: errorMessage });
    return { success: false, error: errorMessage, failureKind: "TRANSIENT" };
  }
}

/**
 * Quick session validation without navigation
 * Checks if current URL indicates active session
 */
export async function isSessionValid(page: Page): Promise<boolean> {
  try {
    const currentUrl = page.url();

    // Valid if on dashboard or any authenticated page
    return (
      currentUrl.includes("/dashboard") ||
      currentUrl.includes("/web/") ||
      currentUrl.includes("/reports/")
    ) && !currentUrl.includes("/login");
  } catch {
    return false;
  }
}

/**
 * Full session check with navigation
 * Use when you need to verify session by navigating to dashboard
 */
export async function checkSession(page: Page): Promise<boolean> {
  try {
    const currentUrl = page.url();
    if (currentUrl.includes("/login")) {
      return false;
    }

    // Try to access dashboard
    await page.goto(`${config.bni.baseUrl}/web/dashboard`, {
      waitUntil: "domcontentloaded",
      timeout: 10000,
    });

    await mediumDelay();

    const newUrl = page.url();
    return !newUrl.includes("/login");
  } catch {
    return false;
  }
}
