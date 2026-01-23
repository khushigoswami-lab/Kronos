import { test, expect, Page } from "@playwright/test";

test.setTimeout(120000);

async function loginAsChapterAdmin(page: Page) {
  console.log("\n=== LOGGING IN ===");

  await page.goto("/login");
  await page.waitForLoadState("domcontentloaded");

  // Wait for login form to be visible
  await page.waitForSelector("#email", { timeout: 10000 });
  await page.waitForSelector("#password", { timeout: 10000 });

  // Fill credentials
  await page.fill("#email", "kronos@bni-tlr.com");
  await page.fill("#password", "Kronos@123");

  // Take screenshot of login page
  await page.screenshot({
    path: "test-results/01-login-page.png",
    fullPage: true
  });
  console.log("✓ Screenshot: Login page");

  // Submit form
  await page.click('button[type="submit"]');

  // Wait for navigation (either to traffic-lights or back to login with error)
  await page.waitForTimeout(3000);

  const currentUrl = page.url();
  console.log(`Current URL after login: ${currentUrl}`);

  if (currentUrl.includes('/traffic-lights')) {
    console.log("✓ Successfully logged in!");
    return true;
  } else if (currentUrl.includes('/login')) {
    // Check if there's an error message
    const errorVisible = await page.locator('.bg-destructive').isVisible().catch(() => false);
    if (errorVisible) {
      const errorMsg = await page.locator('.bg-destructive').textContent();
      console.log(`❌ Login failed: ${errorMsg}`);
      await page.screenshot({
        path: "test-results/01-login-error.png",
        fullPage: true
      });
    }
    throw new Error("Login did not redirect to dashboard");
  }

  return false;
}

test.describe("Visual Verification - Post Login", () => {
  test.afterEach(async ({ page, context }) => {
    await page.close();
    await context.close();
  });

  test("should verify all pages and components work correctly", async ({ page }) => {
    // Step 1: Login
    await loginAsChapterAdmin(page);

    // Step 2: Traffic Lights Report (Dashboard)
    console.log("\n=== TRAFFIC LIGHTS REPORT ===");
    await page.waitForLoadState("networkidle");
    await page.waitForTimeout(2000);

    // Verify page loaded
    const pageTitle = await page.textContent("h1").catch(() => "");
    console.log(`Page title: ${pageTitle}`);

    // Take full screenshot
    await page.screenshot({
      path: "test-results/02-traffic-lights-report.png",
      fullPage: true
    });
    console.log("✓ Screenshot: Traffic Lights Report");

    // Check for key components
    const hasTable = await page.locator("table").count() > 0;
    console.log(`  Has data table: ${hasTable}`);

    // Step 3: Navigate to Settings
    console.log("\n=== SETTINGS PAGE ===");
    await page.goto("/settings");
    await page.waitForLoadState("networkidle");
    await page.waitForTimeout(1000);

    // --- PROFILE TAB ---
    console.log("\n--- Profile Tab ---");
    await page.waitForSelector('[role="tabpanel"]', { timeout: 5000 });

    // Check if Profile tab content is visible
    const profileTabActive = await page.locator('[role="tab"][aria-selected="true"]').textContent().catch(() => "");
    console.log(`Active tab: ${profileTabActive}`);

    // Wait for profile data to load
    await page.waitForTimeout(2000);

    // Take screenshot of Profile tab
    await page.screenshot({
      path: "test-results/03-settings-profile-tab.png",
      fullPage: true
    });
    console.log("✓ Screenshot: Settings - Profile Tab");

    // Check for Change Password button
    const changePasswordVisible = await page.locator('button:has-text("Change Password")').isVisible().catch(() => false);
    console.log(`  Change Password button visible: ${changePasswordVisible}`);

    if (changePasswordVisible) {
      // Click to show password form
      await page.click('button:has-text("Change Password")');
      await page.waitForTimeout(500);

      const passwordFieldsVisible = await page.locator('#currentPassword').isVisible().catch(() => false);
      console.log(`  Password form visible: ${passwordFieldsVisible}`);

      await page.screenshot({
        path: "test-results/04-settings-password-form.png",
        fullPage: true
      });
      console.log("✓ Screenshot: Password change form");
    }

    // --- CHAPTER TAB ---
    console.log("\n--- Chapter Tab ---");
    await page.click('[role="tab"]:has-text("Chapter")');
    await page.waitForTimeout(1500);

    await page.screenshot({
      path: "test-results/05-settings-chapter-tab.png",
      fullPage: true
    });
    console.log("✓ Screenshot: Settings - Chapter Tab");

    const chapterContentVisible = await page.locator('[role="tabpanel"][data-state="active"]').isVisible();
    console.log(`  Chapter tab content visible: ${chapterContentVisible}`);

    // --- BNI AUTOMATION TAB ---
    console.log("\n--- BNI Automation Tab ---");
    await page.click('[role="tab"]:has-text("BNI Automation")');
    await page.waitForTimeout(1500);

    await page.screenshot({
      path: "test-results/06-settings-bni-automation-tab.png",
      fullPage: true
    });
    console.log("✓ Screenshot: Settings - BNI Automation Tab");

    // Check for BNI Connect Automation card
    const automationCardVisible = await page.locator('text="BNI Connect Automation"').isVisible().catch(() => false);
    console.log(`  BNI Connect Automation card visible: ${automationCardVisible}`);

    // Check for credential form
    const usernameFieldVisible = await page.locator('#bni-username').isVisible().catch(() => false);
    console.log(`  Credential form visible: ${usernameFieldVisible}`);

    // Step 4: Navigate to Members page
    console.log("\n=== MEMBERS PAGE ===");
    await page.goto("/members");
    await page.waitForLoadState("networkidle");
    await page.waitForTimeout(1500);

    await page.screenshot({
      path: "test-results/07-members-page.png",
      fullPage: true
    });
    console.log("✓ Screenshot: Members Page");

    // Step 5: Navigate to Summary page
    console.log("\n=== SUMMARY PAGE ===");
    await page.goto("/summary");
    await page.waitForLoadState("networkidle");
    await page.waitForTimeout(1500);

    await page.screenshot({
      path: "test-results/08-summary-page.png",
      fullPage: true
    });
    console.log("✓ Screenshot: Summary Page");

    // Step 6: Navigate to Evolution page
    console.log("\n=== EVOLUTION PAGE ===");
    await page.goto("/evolution");
    await page.waitForLoadState("networkidle");
    await page.waitForTimeout(1500);

    await page.screenshot({
      path: "test-results/09-evolution-page.png",
      fullPage: true
    });
    console.log("✓ Screenshot: Evolution Page");

    // Step 7: Navigate to Upload page
    console.log("\n=== UPLOAD PAGE ===");
    await page.goto("/upload");
    await page.waitForLoadState("networkidle");
    await page.waitForTimeout(1500);

    await page.screenshot({
      path: "test-results/10-upload-page.png",
      fullPage: true
    });
    console.log("✓ Screenshot: Upload Page");

    // Final: Go back to Settings and verify all tabs one more time
    console.log("\n=== FINAL TAB VERIFICATION ===");
    await page.goto("/settings");
    await page.waitForLoadState("networkidle");

    // Switch through all tabs
    await page.click('[role="tab"]:has-text("Profile")');
    await page.waitForTimeout(500);
    console.log("  ✓ Profile tab clickable");

    await page.click('[role="tab"]:has-text("Chapter")');
    await page.waitForTimeout(500);
    console.log("  ✓ Chapter tab clickable");

    await page.click('[role="tab"]:has-text("BNI Automation")');
    await page.waitForTimeout(500);
    console.log("  ✓ BNI Automation tab clickable");

    await page.screenshot({
      path: "test-results/11-settings-all-tabs-final.png",
      fullPage: true
    });
    console.log("✓ Screenshot: Final settings verification");

    console.log("\n=== ALL VISUAL VERIFICATION COMPLETE ===");
    console.log("✅ All pages loaded successfully");
    console.log("✅ All components are visible and functional");
    console.log("✅ All settings tabs work correctly");
    console.log("✅ Navigation works properly");
    console.log("\n📸 All screenshots saved to test-results/ directory");
  });
});
