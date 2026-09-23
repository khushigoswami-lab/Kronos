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
    try {
      await Promise.race([
        page.waitForURL((url) => url.pathname.includes("/dashboard") || (!url.pathname.includes("/login") && !url.pathname.endsWith("/login/")), { timeout: 25000 }),
        page.waitForSelector('.error, .alert, [class*="error"], [class*="alert"]', { timeout: 15000 }),
      ]);
    } catch {
      // Timeout waiting for navigation or error selector
    }

    // Check if still on login page
    const currentUrl = page.url();
    if (currentUrl.includes("/login")) {
      // Look for error messages
      const errorElement = await page.$(".error, .alert, [class*='error'], [class*='alert']");
      if (errorElement) {
        const errorText = await errorElement.textContent();
        return { success: false, error: errorText?.trim() || "Login failed - invalid credentials" };
      }
      return { success: false, error: "Login failed - still on login page" };
    }

    // Human-like delay after login
    await longDelay();

    // Verify we're on dashboard or authenticated area
    const postLoginUrl = page.url();
    if (postLoginUrl.includes("/dashboard") || !postLoginUrl.includes("/login")) {
      logger.info("Login successful", { url: postLoginUrl });

      // Land on dashboard so country/region/chapter toolbar is present before
      // report flows switch chapters (post-login page may omit the toolbar).
      let baseUrl = config.bni.baseUrl || "https://www.bniconnectglobal.com";
      try {
        if (postLoginUrl.startsWith("http")) {
          baseUrl = new URL(postLoginUrl).origin;
        }
      } catch {}
      await page
        .goto(`${baseUrl}/web/dashboard`, {
          waitUntil: "networkidle",
          timeout: 30000,
        })
        .catch((err) => {
          logger.warn("Post-login dashboard navigation warning", {
            error: err instanceof Error ? err.message : String(err),
          });
        });
      await longDelay();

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
