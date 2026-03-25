import { test, expect, type Page } from "@playwright/test";

/**
 * BNI Credential Validation - Screenshot Capture Test
 *
 * This test will:
 * 1. Login to the app
 * 2. Navigate to settings
 * 3. Enter BNI credentials
 * 4. Capture screenshots of each validation stage
 */

const TEST_CREDENTIALS = {
  username: "shahviral18@gmail.com",
  password: "Common123",
};

test.describe("BNI Credential Validation - Screenshot Capture", () => {
  test("should capture screenshots of all 4 validation stages", async ({ page }) => {
    test.setTimeout(180000); // 3 minutes timeout

    console.log("🚀 Starting validation screenshot test...");

    // Step 1: Navigate to login page
    console.log("📍 Navigating to login page...");
    await page.goto("http://localhost:3000/login");
    await page.waitForLoadState("networkidle");

    // Take screenshot of login page
    await page.screenshot({
      path: "test-results/00-login-page.png",
      fullPage: true
    });

    // Step 2: Login (you may need to adjust credentials based on your test setup)
    console.log("🔐 Logging in...");

    // Check if we need to create a test admin account or use existing
    const emailInput = page.locator('input[type="email"]');
    const passwordInput = page.locator('input[type="password"]');

    // Try to fill login form - using existing admin account from database
    try {
      await emailInput.fill("admin@bni-tlr.com");
      await passwordInput.fill("Admin123!");

      // Submit login
      await page.click('button[type="submit"]');

      // Wait for redirect
      await page.waitForTimeout(3000);

      // Check if we're logged in (should not be on login page)
      const currentUrl = page.url();
      console.log(`Current URL after login: ${currentUrl}`);

      if (currentUrl.includes('/login')) {
        console.log("⚠️ Login failed - you may need to adjust test credentials");
        console.log("💡 Please ensure you have a test admin account set up");
        throw new Error("Login failed - please set up test admin credentials");
      }
    } catch (error) {
      console.error("❌ Login error:", error);
      await page.screenshot({ path: "test-results/00-login-error.png", fullPage: true });
      throw error;
    }

    // Step 3: Navigate to settings page
    console.log("📍 Navigating to settings page...");
    await page.goto("http://localhost:3000/settings");
    await page.waitForLoadState("networkidle");
    await page.waitForTimeout(2000);

    // Take screenshot of settings page
    await page.screenshot({
      path: "test-results/01-settings-page.png",
      fullPage: true
    });

    // Step 4: Clear existing credentials if present
    console.log("🧹 Checking for existing credentials...");
    const removeButton = page.locator('button:has-text("Remove")');
    if (await removeButton.isVisible({ timeout: 2000 })) {
      console.log("🗑️ Removing existing credentials...");

      // Accept the confirmation dialog
      page.once('dialog', dialog => {
        console.log(`Dialog message: ${dialog.message()}`);
        dialog.accept();
      });

      await removeButton.click();

      // Wait for removal to complete
      await expect(page.locator('text=/Credentials removed/i')).toBeVisible({ timeout: 5000 });
      console.log("✅ Existing credentials removed");

      await page.screenshot({
        path: "test-results/02-credentials-removed.png",
        fullPage: true
      });

      await page.waitForTimeout(1000);
    } else {
      console.log("ℹ️ No existing credentials to remove");
    }

    // Step 5: Fill in new credentials
    console.log("📝 Filling in BNI credentials...");
    await page.fill('input[id="bni-username"]', TEST_CREDENTIALS.username);
    await page.fill('input[id="bni-password"]', TEST_CREDENTIALS.password);

    await page.screenshot({
      path: "test-results/03-credentials-filled.png",
      fullPage: true
    });

    // Step 6: Submit credentials and continuously capture screenshots
    console.log("🚀 Submitting credentials and starting validation...");
    await page.click('button[type="submit"]');

    console.log("\n📸 Starting continuous screenshot capture (every 1 second)...\n");

    const startTime = Date.now();
    const maxWaitTime = 150000; // 2.5 minutes max
    const screenshotInterval = 1000; // Take screenshot every 1 second
    let screenshotCount = 0;
    let isCompleted = false;

    // Continuous screenshot loop
    while (Date.now() - startTime < maxWaitTime && !isCompleted) {
      const elapsedSeconds = ((Date.now() - startTime) / 1000).toFixed(1);
      screenshotCount++;

      // Take screenshot
      const screenshotPath = `test-results/validation-${String(screenshotCount).padStart(3, '0')}-at-${elapsedSeconds}s.png`;
      await page.screenshot({
        path: screenshotPath,
        fullPage: true
      });

      // Check what's currently visible on the page
      let currentStatus = "unknown";

      if (await page.locator('text=Initializing browser automation...').isVisible({ timeout: 100 })) {
        currentStatus = "INITIALIZING";
      } else if (await page.locator('text=Logging in to BNI Connect...').isVisible({ timeout: 100 })) {
        currentStatus = "LOGGING_IN";
      } else if (await page.locator('text=Verifying access with test report...').isVisible({ timeout: 100 })) {
        currentStatus = "VERIFYING_ACCESS";
      } else if (await page.locator('.text-green-600:has-text("Success")').isVisible({ timeout: 100 })) {
        currentStatus = "COMPLETED";
        isCompleted = true;
      } else if (await page.locator('text=Credentials saved, pending validation').isVisible({ timeout: 100 })) {
        currentStatus = "PENDING_VALIDATION";
      } else if (await page.locator('.text-red-600').isVisible({ timeout: 100 })) {
        currentStatus = "ERROR";
        const errorText = await page.locator('.text-red-600').textContent();
        console.log(`❌ Screenshot ${screenshotCount} (${elapsedSeconds}s): ERROR - ${errorText}`);

        await page.screenshot({
          path: "test-results/final-error-state.png",
          fullPage: true
        });

        throw new Error(`Validation failed: ${errorText}`);
      }

      console.log(`📸 Screenshot ${screenshotCount} (${elapsedSeconds}s): ${currentStatus}`);

      // If completed, take a few more screenshots to confirm
      if (isCompleted) {
        console.log("\n🎉 Success state detected! Taking final confirmation screenshots...\n");

        for (let i = 1; i <= 3; i++) {
          await page.waitForTimeout(1000);
          screenshotCount++;
          const finalPath = `test-results/validation-${String(screenshotCount).padStart(3, '0')}-final-confirmation-${i}.png`;
          await page.screenshot({
            path: finalPath,
            fullPage: true
          });
          console.log(`📸 Final screenshot ${i}/3 saved`);
        }

        // Success! Screenshots captured

        const totalTime = ((Date.now() - startTime) / 1000).toFixed(1);
        console.log("\n✅ Validation completed successfully!");
        console.log(`📊 Total time: ${totalTime}s`);
        console.log(`📸 Total screenshots: ${screenshotCount}`);
        console.log(`📁 Screenshots saved in: test-results/`);

        return; // Success!
      }

      // Wait before next screenshot
      await page.waitForTimeout(screenshotInterval);
    }

    // If we got here, we timed out
    console.error("\n❌ Validation timed out after 2.5 minutes");
    console.log(`📸 Total screenshots captured: ${screenshotCount}`);

    await page.screenshot({
      path: "test-results/final-timeout-state.png",
      fullPage: true
    });

    throw new Error("Validation timed out - did not reach COMPLETED state");
  });
});
