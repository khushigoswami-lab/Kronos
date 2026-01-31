import { Page } from "playwright";
import { config } from "../config";
import { logger } from "../utils/logger";
import { shortDelay, mediumDelay, longDelay } from "../utils/delays";

export interface LoginResult {
  success: boolean;
  error?: string;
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

    // Screenshot 1: After page load
    await page.screenshot({ path: 'worker/bni-1-loaded.png', fullPage: true });
    logger.info("Screenshot 1: Page loaded");

    // Human-like delay after page load
    await longDelay();

    // Wait for login form to be visible
    await page.waitForSelector('input[type="text"], input[type="email"]', {
      timeout: 10000,
    });

    logger.debug("Login form found, filling credentials");

    // Screenshot 2: Login form visible
    await page.screenshot({ path: 'worker/bni-2-form-found.png', fullPage: true });
    logger.info("Screenshot 2: Login form found");

    // ================================================
    // SELECTORS FROM CODEGEN
    // ================================================

    // Fill username
    const usernameField = page.getByRole("textbox", { name: "Username" });
    await usernameField.click();
    await shortDelay();
    await usernameField.fill(username);

    // Human-like delay between fields
    await mediumDelay();

    // Fill password
    const passwordField = page.getByRole("textbox", { name: "Password" });
    await passwordField.click();
    await shortDelay();
    await passwordField.fill(password);

    // Human-like delay before clicking login
    await mediumDelay();

    logger.debug("Credentials filled, clicking Sign In button");

    // Screenshot 3: Before clicking Sign In
    await page.screenshot({ path: 'worker/bni-3-before-signin.png', fullPage: true });
    logger.info("Screenshot 3: Credentials filled");

    // Click Sign In button
    await page.getByRole("button", { name: "Sign In" }).click();

    // Screenshot 4: After clicking Sign In
    await page.screenshot({ path: 'worker/bni-4-after-signin.png', fullPage: true });
    logger.info("Screenshot 4: After clicking Sign In");

    // Wait for navigation to dashboard
    try {
      await page.waitForURL("**/dashboard**", { timeout: 20000 });

      // Screenshot 5: Dashboard loaded
      await page.screenshot({ path: 'worker/bni-5-dashboard.png', fullPage: true });
      logger.info("Screenshot 5: Dashboard loaded");
    } catch {
      // Screenshot 6: Timeout/error state
      await page.screenshot({ path: 'worker/bni-6-error.png', fullPage: true });
      logger.info("Screenshot 6: Error state");

      // Check if still on login page
      const currentUrl = page.url();
      if (currentUrl.includes("/login")) {
        // Look for error messages
        const errorElement = await page.$(".error, .alert, [class*='error']");
        if (errorElement) {
          const errorText = await errorElement.textContent();
          return { success: false, error: errorText?.trim() || "Login failed" };
        }
        return { success: false, error: "Login failed - still on login page" };
      }
    }

    // Human-like delay after login
    await longDelay();

    // Verify we're on dashboard
    const currentUrl = page.url();
    if (currentUrl.includes("/dashboard") || !currentUrl.includes("/login")) {
      logger.info("Login successful", { url: currentUrl });
      return { success: true };
    }

    return { success: false, error: "Login failed - unexpected page" };
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    logger.error("Login failed", { error: errorMessage });
    return { success: false, error: errorMessage };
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
