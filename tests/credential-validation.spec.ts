import { test, expect } from "@playwright/test";

test.describe("BNI Credential Validation", () => {
  test("should validate credentials immediately after saving", async ({ page }) => {
    // Login as admin
    await page.goto("http://localhost:3000/auth/signin");

    await page.fill('input[name="email"]', "admin@bni-tlr.com");
    await page.fill('input[name="password"]', "Admin123!");
    await page.click('button[type="submit"]');

    // Wait for redirect to dashboard
    await page.waitForURL("**/dashboard**", { timeout: 10000 });

    // Navigate to Settings > BNI Automation tab
    await page.goto("http://localhost:3000/settings?tab=bni-automation");
    await page.waitForLoadState("networkidle");

    // Fill in BNI credentials
    await page.fill('input[id="bni-username"]', "shahviral18@gmail.com");
    await page.fill('input[id="bni-password"]', "Common123");

    // Click Save
    await page.click('button[type="submit"]');

    // Should see "Testing credentials..." toast
    await expect(page.locator('text=Testing credentials...')).toBeVisible({ timeout: 2000 });

    // Wait for validation to complete (up to 30 seconds)
    // Should see either success or error toast
    const successToast = page.locator('text=/Credentials validated successfully/i');
    const errorToast = page.locator('text=/Invalid credentials/i');
    const timeoutToast = page.locator('text=/validation in progress/i');

    await Promise.race([
      successToast.waitFor({ state: "visible", timeout: 35000 }),
      errorToast.waitFor({ state: "visible", timeout: 35000 }),
      timeoutToast.waitFor({ state: "visible", timeout: 35000 }),
    ]);

    // Check which outcome we got
    const isSuccess = await successToast.isVisible().catch(() => false);
    const isError = await errorToast.isVisible().catch(() => false);
    const isTimeout = await timeoutToast.isVisible().catch(() => false);

    console.log("Validation result:", {
      success: isSuccess,
      error: isError,
      timeout: isTimeout,
    });

    // We expect success with valid credentials
    expect(isSuccess).toBe(true);

    // Verify credential status card shows "Validated"
    await expect(page.locator('text=/Credentials validated/i')).toBeVisible({ timeout: 5000 });
  });
});
