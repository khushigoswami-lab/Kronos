import { test, expect } from "@playwright/test";

const BASE_URL = "http://localhost:3000";

test.describe("BNI Credential Validation E2E", () => {
  test("should validate credentials immediately after saving", async ({ page }) => {
    test.setTimeout(120000); // 2 minute timeout for the whole test

    // Login as admin
    await page.goto(`${BASE_URL}/auth/signin`);
    await page.waitForLoadState("networkidle");

    // Fill in login form
    await page.fill('input[name="email"]', "admin@bni-tlr.com");
    await page.fill('input[name="password"]', "Admin123!");

    // Click submit and wait for navigation
    await Promise.all([
      page.waitForURL((url) => !url.pathname.includes('/auth/signin'), { timeout: 15000 }),
      page.click('button[type="submit"]'),
    ]);

    // Wait for page to be fully loaded
    await page.waitForLoadState("networkidle");

    // Wait a bit for session to be fully established
    await page.waitForTimeout(2000);
    console.log("✓ Login successful");

    // Navigate to Settings > BNI Automation tab
    await page.goto(`${BASE_URL}/settings?tab=bni-automation`);
    await page.waitForLoadState("networkidle");
    console.log("✓ Navigated to BNI Automation settings");

    // Wait for the form to be visible
    await page.waitForSelector('input[id="bni-username"]', { timeout: 5000 });

    // Fill in BNI credentials
    await page.fill('input[id="bni-username"]', "shahviral18@gmail.com");
    await page.fill('input[id="bni-password"]', "Common123");
    console.log("✓ Filled in credentials");

    // Click Save button
    await page.click('button[type="submit"]:has-text("Save")');
    console.log("✓ Clicked Save button");

    // Should see "Testing credentials..." toast
    const testingToast = page.locator('text=/Testing credentials/i');
    await expect(testingToast).toBeVisible({ timeout: 3000 });
    console.log("✓ 'Testing credentials...' toast appeared");

    // Wait for validation to complete (up to 50 seconds)
    console.log("⏳ Waiting for validation (up to 50 seconds)...");

    const successToast = page.locator('text=/Credentials validated successfully/i');
    const errorToast = page.locator('text=/Invalid credentials/i');
    const timeoutToast = page.locator('text=/validation in progress/i');

    let isSuccess = false;
    let isError = false;
    let isTimeout = false;

    try {
      await Promise.race([
        successToast.waitFor({ state: "visible", timeout: 50000 }),
        errorToast.waitFor({ state: "visible", timeout: 50000 }),
        timeoutToast.waitFor({ state: "visible", timeout: 50000 }),
      ]);

      // Check which outcome we got
      isSuccess = await successToast.isVisible().catch(() => false);
      isError = await errorToast.isVisible().catch(() => false);
      isTimeout = await timeoutToast.isVisible().catch(() => false);

      console.log("\n=== VALIDATION RESULT ===");
      console.log("Success:", isSuccess);
      console.log("Error:", isError);
      console.log("Timeout:", isTimeout);

      if (isSuccess) {
        console.log("✅ SUCCESS: Credentials validated successfully!");

        // Verify credential status shows "Validated"
        await page.waitForSelector('text=/Credentials validated/i', { timeout: 5000 });
        console.log("✓ Credential status updated to 'Validated'");

        // Navigate to Traffic Lights page to check badge
        await page.goto(`${BASE_URL}/traffic-lights`);
        await page.waitForLoadState("networkidle");

        // Wait a moment for the badge to load
        await page.waitForTimeout(2000);

        console.log("✓ Badge should now show green status on Traffic Lights page");

      } else if (isError) {
        console.log("❌ ERROR: Credentials validation failed");
        const errorText = await errorToast.textContent();
        console.log("Error message:", errorText);
      } else if (isTimeout) {
        console.log("⏳ TIMEOUT: Validation still in progress");
      }

    } catch (error) {
      console.log("❌ TIMEOUT: No validation result received after 50 seconds");
      throw error;
    }

    // Final assertion - verify we got success outcome
    expect(isSuccess).toBe(true);
  });
});
