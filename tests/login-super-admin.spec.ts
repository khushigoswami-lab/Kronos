import { test, expect } from "@playwright/test";

test.setTimeout(60000);

test.describe("Super Admin Login Test", () => {
  test("should login as Super Admin successfully", async ({ page }) => {
    console.log("Starting Super Admin login test...");

    // Go to login page
    await page.goto("/login");
    console.log("Navigated to login page");

    // Take screenshot of login page
    await page.screenshot({ path: "test-results/super-admin-01-login-page.png" });

    // Fill in credentials
    await page.fill("#email", "admin@bni-tlr.com");
    await page.fill("#password", "Admin@123");
    console.log("Filled in credentials");

    // Take screenshot before submit
    await page.screenshot({ path: "test-results/super-admin-02-before-submit.png" });

    // Click submit
    await page.click('button[type="submit"]');
    console.log("Clicked submit button");

    // Wait for navigation - increase timeout to see what happens
    try {
      await page.waitForURL(/\/(traffic-lights|dashboard|admin)/, { timeout: 30000 });
      console.log("Successfully navigated to:", page.url());

      // Take screenshot after login
      await page.screenshot({ path: "test-results/super-admin-03-after-login.png", fullPage: true });

      // Check if we're on the expected page
      const url = page.url();
      console.log("Final URL:", url);
      expect(url).toMatch(/\/(traffic-lights|dashboard|members|evolution|summary|settings|admin)/);

      // Try navigating to Super Admin dashboard
      await page.goto("/admin");
      await page.waitForLoadState("networkidle");
      console.log("Navigated to admin dashboard");

      await page.screenshot({ path: "test-results/super-admin-04-admin-dashboard.png", fullPage: true });

      // Try navigating to Admin Users page
      await page.goto("/admin/users");
      await page.waitForLoadState("networkidle");
      console.log("Navigated to admin users page");

      await page.screenshot({ path: "test-results/super-admin-05-admin-users.png", fullPage: true });

      console.log("✅ Super Admin login test PASSED");
    } catch (error) {
      console.error("❌ Error during navigation:", error);
      await page.screenshot({ path: "test-results/super-admin-ERROR.png", fullPage: true });
      throw error;
    }
  });
});
