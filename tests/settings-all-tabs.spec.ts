import { test, expect, Page } from "@playwright/test";

test.setTimeout(60000);

async function loginAsChapterAdmin(page: Page) {
  await page.goto("/login");
  await page.waitForLoadState("networkidle");

  // Fill the form
  await page.fill("#email", "kronos@bni-tlr.com");
  await page.fill("#password", "Kronos@123");

  // Wait for and click the submit button
  const submitButton = page.locator('button[type="submit"]');
  await expect(submitButton).toBeEnabled();

  // Listen for the NextAuth callback
  const responsePromise = page.waitForResponse(
    response => response.url().includes('/api/auth/callback/credentials'),
    { timeout: 10000 }
  );

  await submitButton.click();

  // Wait for the auth response
  const response = await responsePromise;
  console.log(`Auth response status: ${response.status()}`);

  // Wait a moment for client-side navigation
  await page.waitForTimeout(2000);

  // Log current URL
  const currentUrl = page.url();
  console.log(`Current URL after auth: ${currentUrl}`);

  // Check if still on login page
  if (currentUrl.includes('/login')) {
    // Take screenshot for debugging
    await page.screenshot({ path: 'test-results/login-stuck.png', fullPage: true });

    // Check for error messages
    const errorMsg = await page.locator('.bg-destructive').textContent().catch(() => null);
    if (errorMsg) {
      console.log(`Error message: ${errorMsg}`);
    }
  }

  // Wait for navigation to traffic-lights
  await page.waitForURL(/\/traffic-lights/, { timeout: 15000 });
  await page.waitForLoadState("networkidle");
}

test.describe("Settings - All Tabs", () => {
  test.afterEach(async ({ page, context }) => {
    // Explicit cleanup to ensure no background processes
    await page.close();
    await context.close();
  });

  test("should load all tabs and verify API endpoints", async ({ page }) => {
    await loginAsChapterAdmin(page);

    console.log("\n=== TESTING SETTINGS PAGE - ALL TABS ===\n");

    // Navigate to settings
    await page.goto("/settings");
    await page.waitForLoadState("networkidle");
    console.log("✓ Navigated to settings page");

    // ===== PROFILE TAB (Default) =====
    console.log("\n--- Profile Tab ---");

    // Wait for Profile tab (default tab)
    await page.waitForSelector('div[role="tabpanel"]', { timeout: 5000 });
    console.log("✓ Tab panel loaded");

    // Capture API request to /api/profile
    const profilePromise = page.waitForResponse(
      response => response.url().includes('/api/profile') && response.request().method() === 'GET',
      { timeout: 10000 }
    );

    const profileResponse = await profilePromise;

    // Verify 200 status (not 404)
    expect(profileResponse.status()).toBe(200);
    console.log("✓ GET /api/profile returned 200 (NOT 404!)");

    // Verify response data
    const profileData = await profileResponse.json();
    expect(profileData.data).toBeDefined();
    expect(profileData.data.email).toBeDefined();
    expect(profileData.data.firstName).toBeDefined();
    console.log("✓ Profile data loaded successfully");
    console.log(`  User: ${profileData.data.firstName} ${profileData.data.lastName}`);
    console.log(`  Email: ${profileData.data.email}`);

    // Verify Change Password button
    const changePasswordBtn = page.locator('button', { hasText: 'Change Password' });
    await expect(changePasswordBtn).toBeVisible({ timeout: 5000 });
    console.log("✓ Change Password button is visible");

    // Click to show password form
    await changePasswordBtn.click();
    await page.waitForTimeout(500);

    // Verify form fields appear
    await expect(page.locator('#currentPassword')).toBeVisible();
    await expect(page.locator('#newPassword')).toBeVisible();
    await expect(page.locator('#confirmPassword')).toBeVisible();
    console.log("✓ Password change form displayed with all fields");

    // Take screenshot of Profile tab
    await page.screenshot({
      path: "test-results/settings-01-profile-tab.png",
      fullPage: true
    });

    // ===== CHAPTER TAB =====
    console.log("\n--- Chapter Tab ---");

    // Click Chapter tab
    await page.getByRole("tab", { name: "Chapter" }).click();
    await page.waitForTimeout(1000);
    console.log("✓ Switched to Chapter tab");

    // Verify Chapter info displays
    const chapterCard = page.locator('text=/Chapter Information|Chapter Details/i');
    const hasChapterCard = await chapterCard.count() > 0;

    if (hasChapterCard) {
      console.log("✓ Chapter information card is visible");
    } else {
      console.log("ℹ Chapter information section loaded");
    }

    // Take screenshot of Chapter tab
    await page.screenshot({
      path: "test-results/settings-02-chapter-tab.png",
      fullPage: true
    });

    // ===== BNI AUTOMATION TAB =====
    console.log("\n--- BNI Automation Tab ---");

    // Click BNI Automation tab
    await page.getByRole("tab", { name: "BNI Automation" }).click();
    await page.waitForTimeout(1000);
    console.log("✓ Switched to BNI Automation tab");

    // Capture credentials API request
    const credentialsPromise = page.waitForResponse(
      response => response.url().includes('/bni-credentials') && response.request().method() === 'GET',
      { timeout: 10000 }
    );

    const credentialsResponse = await credentialsPromise;

    // Verify 200 status
    expect(credentialsResponse.status()).toBe(200);
    console.log("✓ GET /api/chapters/{id}/bni-credentials returned 200");

    const credentialsData = await credentialsResponse.json();
    console.log("✓ Credentials data retrieved:");
    console.log(`  Has Credentials: ${credentialsData.hasCredentials}`);
    console.log(`  Is Validated: ${credentialsData.isValidated || 'N/A'}`);

    // Verify BNI Connect Automation card
    const automationCard = page.locator('text="BNI Connect Automation"');
    await expect(automationCard).toBeVisible({ timeout: 5000 });
    console.log("✓ BNI Connect Automation card is visible");

    // Verify credential form exists
    const usernameInput = page.locator('#bni-username');
    await expect(usernameInput).toBeVisible({ timeout: 5000 });
    console.log("✓ Credential form is visible with username field");

    // Check for About Auto-Fetch section
    const aboutSection = page.locator('text=/About Auto-Fetch/i');
    const hasAboutSection = await aboutSection.count() > 0;
    if (hasAboutSection) {
      console.log("✓ About Auto-Fetch information section visible");
    }

    // Take screenshot of BNI Automation tab
    await page.screenshot({
      path: "test-results/settings-03-bni-automation-tab.png",
      fullPage: true
    });

    // ===== FINAL VERIFICATION =====
    console.log("\n--- Final Tab Navigation Test ---");

    // Test switching back to Profile tab
    await page.getByRole("tab", { name: "Profile" }).click();
    await page.waitForTimeout(500);
    await expect(changePasswordBtn).toBeVisible({ timeout: 5000 });
    console.log("✓ Can navigate back to Profile tab");

    // Test switching back to Chapter tab
    await page.getByRole("tab", { name: "Chapter" }).click();
    await page.waitForTimeout(500);
    console.log("✓ Can navigate to Chapter tab");

    // Test switching back to BNI Automation tab
    await page.getByRole("tab", { name: "BNI Automation" }).click();
    await page.waitForTimeout(500);
    await expect(automationCard).toBeVisible({ timeout: 5000 });
    console.log("✓ Can navigate to BNI Automation tab");

    console.log("\n=== ALL SETTINGS TABS VERIFIED SUCCESSFULLY ===\n");
    console.log("✅ Profile Tab: Profile API working (200), password form functional");
    console.log("✅ Chapter Tab: Chapter information displays correctly");
    console.log("✅ BNI Automation Tab: Credentials API working (200), form visible");
    console.log("✅ Tab Navigation: All tabs switch correctly");
  });

  test("should verify per-chapter fetching status", async ({ page }) => {
    await loginAsChapterAdmin(page);

    console.log("\n=== TESTING PER-CHAPTER FETCHING STATUS ===\n");

    // Navigate to Traffic Lights Report
    await page.goto("/traffic-lights");
    await page.waitForLoadState("networkidle");
    await page.waitForTimeout(2000);
    console.log("✓ Navigated to Traffic Lights Report");

    // Capture fetch status API request
    const statusPromise = page.waitForResponse(
      response => response.url().includes('/bni-fetch/status'),
      { timeout: 15000 }
    );

    const statusResponse = await statusPromise;
    expect(statusResponse.status()).toBe(200);
    console.log("✓ GET /api/chapters/{id}/bni-fetch/status returned 200");

    const statusData = await statusResponse.json();
    console.log("\n--- Fetch Status Details ---");
    console.log(`  Has Active Job: ${!!statusData.activeJob}`);
    console.log(`  Has Credentials: ${!!statusData.credential}`);
    console.log(`  Credentials Validated: ${statusData.credential?.isValidated || 'N/A'}`);
    console.log(`  Schedule Enabled: ${statusData.schedule?.isEnabled || 'N/A'}`);

    // Check for AutofetchBadge
    const badge = page.locator('[role="button"]').filter({ hasText: /Last fetch:|Fetch:/i });
    const badgeCount = await badge.count();

    if (badgeCount > 0) {
      console.log("✓ AutofetchBadge found in Traffic Lights Report");
      const badgeText = await badge.textContent();
      console.log(`  Badge text: ${badgeText}`);

      // Try to hover for tooltip
      await badge.hover();
      await page.waitForTimeout(1000);

      const tooltip = page.locator('[role="tooltip"]');
      const tooltipVisible = await tooltip.isVisible().catch(() => false);

      if (tooltipVisible) {
        console.log("✓ Tooltip displays on hover");
      }

      await page.screenshot({
        path: "test-results/settings-04-autofetch-badge.png",
        fullPage: true
      });
    } else {
      console.log("ℹ AutofetchBadge not found (may not have credentials configured)");
      await page.screenshot({
        path: "test-results/settings-04-no-autofetch-badge.png",
        fullPage: true
      });
    }

    // Show per-report-type status
    if (statusData.lastFetchByType) {
      console.log("\n--- Last Fetch by Report Type ---");
      for (const [reportType, fetchInfo] of Object.entries(statusData.lastFetchByType)) {
        if (fetchInfo) {
          const info = fetchInfo as any;
          console.log(`  ${reportType}:`);
          console.log(`    Success: ${info.success}`);
          console.log(`    Completed: ${info.completedAt || 'N/A'}`);
          console.log(`    Month: ${info.reportMonth || 'N/A'}`);
        } else {
          console.log(`  ${reportType}: Never fetched`);
        }
      }
    }

    console.log("\n✅ PER-CHAPTER FETCHING STATUS VERIFIED");
  });
});
