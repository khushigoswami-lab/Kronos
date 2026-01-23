import { test, expect, Page } from "@playwright/test";

test.setTimeout(60000);

async function loginAsChapterAdmin(page: Page) {
  await page.goto("/login");
  await page.fill("#email", "kronos@bni-tlr.com");
  await page.fill("#password", "Kronos@123");
  await page.click('button[type="submit"]');
  await page.waitForURL(/\/traffic-lights/, { timeout: 15000 });
}

test.describe("Settings - Profile Tab", () => {
  test.afterEach(async ({ page, context }) => {
    // Explicit cleanup to ensure no background processes
    await page.close();
    await context.close();
  });

  test("should load Profile tab without 404 errors", async ({ page }) => {
    await loginAsChapterAdmin(page);

    // Navigate to settings
    await page.goto("/settings");
    await page.waitForLoadState("networkidle");

    // Wait for Profile tab (default tab)
    await page.waitForSelector('div[role="tabpanel"]', { timeout: 5000 });

    // Capture API request to /api/profile
    const profileRequest = page.waitForResponse(
      response => response.url().includes('/api/profile') && response.request().method() === 'GET'
    );

    // Wait for the request
    const response = await profileRequest;

    // Verify 200 status (not 404)
    expect(response.status()).toBe(200);
    console.log("✓ GET /api/profile returned 200");

    // Verify response data
    const data = await response.json();
    expect(data.data).toBeDefined();
    expect(data.data.email).toBeDefined();
    expect(data.data.firstName).toBeDefined();
    console.log("✓ Profile data loaded successfully");

    // Take screenshot
    await page.screenshot({
      path: "test-results/settings-profile-tab-loaded.png",
      fullPage: true
    });
  });

  test("should display Change Password button", async ({ page }) => {
    await loginAsChapterAdmin(page);

    await page.goto("/settings");
    await page.waitForLoadState("networkidle");

    // Wait for Change Password button
    const changePasswordBtn = page.locator('button', { hasText: 'Change Password' });
    await expect(changePasswordBtn).toBeVisible({ timeout: 5000 });
    console.log("✓ Change Password button is visible");

    await page.screenshot({
      path: "test-results/settings-profile-change-password-btn.png",
      fullPage: true
    });
  });

  test("should show password change form", async ({ page }) => {
    await loginAsChapterAdmin(page);

    await page.goto("/settings");
    await page.waitForLoadState("networkidle");

    // Click Change Password button
    await page.click('button:has-text("Change Password")');
    await page.waitForTimeout(500);

    // Verify form fields appear
    await expect(page.locator('#currentPassword')).toBeVisible();
    await expect(page.locator('#newPassword')).toBeVisible();
    await expect(page.locator('#confirmPassword')).toBeVisible();
    console.log("✓ Password change form displayed");

    await page.screenshot({
      path: "test-results/settings-profile-password-form.png",
      fullPage: true
    });
  });
});
