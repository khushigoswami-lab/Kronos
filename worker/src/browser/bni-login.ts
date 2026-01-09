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
    await page.waitForSelector('input[type="text"], input[type="email"]', {
      timeout: 10000,
    });

    logger.debug("Login form found, filling credentials");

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

    // Click Sign In button
    await page.getByRole("button", { name: "Sign In" }).click();

    // Wait for navigation to dashboard
    try {
      await page.waitForURL("**/dashboard**", { timeout: 20000 });
    } catch {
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
