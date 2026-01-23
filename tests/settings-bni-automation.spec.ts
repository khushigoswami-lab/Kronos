import { test, expect, Page } from "@playwright/test";

test.setTimeout(60000);

async function loginAsChapterAdmin(page: Page) {
  await page.goto("/login");
  await page.fill("#email", "kronos@bni-tlr.com");
  await page.fill("#password", "Kronos@123");
  await page.click('button[type="submit"]');
  await page.waitForURL(/\/traffic-lights/, { timeout: 15000 });
}

test.describe("Settings - BNI Automation Tab", () => {
  test.afterEach(async ({ page, context }) => {
    // Explicit cleanup to ensure no background processes
    await page.close();
    await context.close();
  });

  test("should load BNI Automation tab with credentials endpoint", async ({ page }) => {
    await loginAsChapterAdmin(page);

    // Navigate to settings with BNI Automation tab
    await page.goto("/settings?tab=bni-automation");
    await page.waitForLoadState("networkidle");

    // Wait for BNI Automation tab to be active
    await page.waitForSelector('[role="tabpanel"]', { timeout: 5000 });

    // Capture credentials API request
    const credentialsRequest = page.waitForResponse(
      response => response.url().includes('/bni-credentials') && response.request().method() === 'GET',
      { timeout: 10000 }
    );

    const response = await credentialsRequest;

    // Verify 200 status
    expect(response.status()).toBe(200);
    console.log("✓ GET /api/chapters/{id}/bni-credentials returned 200");

    const data = await response.json();
    console.log("✓ Credentials data:", {
      hasCredentials: data.hasCredentials,
      isValidated: data.isValidated
    });

    await page.screenshot({
      path: "test-results/settings-bni-automation-loaded.png",
      fullPage: true
    });
  });

  test("should display BNI Connect Automation card", async ({ page }) => {
    await loginAsChapterAdmin(page);

    await page.goto("/settings?tab=bni-automation");
    await page.waitForLoadState("networkidle");

    // Verify card title
    const cardTitle = page.locator('text="BNI Connect Automation"');
    await expect(cardTitle).toBeVisible({ timeout: 5000 });
    console.log("✓ BNI Connect Automation card is visible");

    // Verify credential form exists
    const usernameInput = page.locator('#bni-username');
    await expect(usernameInput).toBeVisible({ timeout: 5000 });
    console.log("✓ Credential form is visible");

    await page.screenshot({
      path: "test-results/settings-bni-automation-form.png",
      fullPage: true
    });
  });
});
