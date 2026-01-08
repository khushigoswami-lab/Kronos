import { test, expect } from "@playwright/test";

test.setTimeout(60000);

test.describe("Chapter Admin Login Test", () => {
  test("should login as Chapter Admin successfully", async ({ page }) => {
    console.log("Starting Chapter Admin login test...");

    // Go to login page
    await page.goto("/login");
    console.log("Navigated to login page");

    // Take screenshot of login page
    await page.screenshot({ path: "test-results/chapter-admin-01-login-page.png" });

    // Fill in credentials
    await page.fill("#email", "kronos@bni-tlr.com");
    await page.fill("#password", "Kronos@123");
    console.log("Filled in credentials");

    // Take screenshot before submit
    await page.screenshot({ path: "test-results/chapter-admin-02-before-submit.png" });

    // Click submit
    await page.click('button[type="submit"]');
    console.log("Clicked submit button");

    // Wait for navigation - increase timeout to see what happens
    try {
      await page.waitForURL(/\/(traffic-lights|dashboard|admin)/, { timeout: 30000 });
      console.log("Successfully navigated to:", page.url());

      // Take screenshot after login
      await page.screenshot({ path: "test-results/chapter-admin-03-after-login.png", fullPage: true });

      // Check if we're on the expected page
      const url = page.url();
      console.log("Final URL:", url);
      expect(url).toMatch(/\/(traffic-lights|dashboard|members|evolution|summary|settings|admin)/);

      // Try navigating to a Chapter Admin page
      await page.goto("/traffic-lights");
      await page.waitForLoadState("networkidle");
      console.log("Navigated to traffic-lights page");

      await page.screenshot({ path: "test-results/chapter-admin-04-traffic-lights.png", fullPage: true });

      console.log("✅ Chapter Admin login test PASSED");
    } catch (error) {
      console.error("❌ Error during navigation:", error);
      await page.screenshot({ path: "test-results/chapter-admin-ERROR.png", fullPage: true });
      throw error;
    }
  });
});
