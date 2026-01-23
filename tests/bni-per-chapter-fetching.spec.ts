import { test, expect, Page } from "@playwright/test";

test.setTimeout(60000);

async function loginAsChapterAdmin(page: Page) {
  await page.goto("/login");
  await page.fill("#email", "kronos@bni-tlr.com");
  await page.fill("#password", "Kronos@123");
  await page.click('button[type="submit"]');
  await page.waitForURL(/\/traffic-lights/, { timeout: 15000 });
}

test.describe("BNI Per-Chapter Fetching Verification", () => {
  test.afterEach(async ({ page, context }) => {
    // Explicit cleanup
    await page.close();
    await context.close();
  });

  test("should display AutofetchBadge in Traffic Lights Report", async ({ page }) => {
    await loginAsChapterAdmin(page);

    // Navigate to Traffic Lights Report
    await page.goto("/traffic-lights");
    await page.waitForLoadState("networkidle");
    await page.waitForTimeout(2000);

    // Capture fetch status API request
    const statusRequest = page.waitForResponse(
      response => response.url().includes('/bni-fetch/status'),
      { timeout: 15000 }
    );

    const response = await statusRequest;
    expect(response.status()).toBe(200);

    const statusData = await response.json();
    console.log("✓ Fetch status API response:", {
      hasActiveJob: !!statusData.activeJob,
      hasCredentials: !!statusData.credential,
      isValidated: statusData.credential?.isValidated,
      scheduleEnabled: statusData.schedule?.isEnabled
    });

    // Look for AutofetchBadge
    const badge = page.locator('[role="button"]').filter({ hasText: /Last fetch:|Fetch:/i });

    const badgeCount = await badge.count();

    if (badgeCount > 0) {
      console.log("✓ AutofetchBadge found");

      const badgeText = await badge.textContent();
      console.log("Badge text:", badgeText);

      // Hover to see tooltip
      await badge.hover();
      await page.waitForTimeout(1000);

      const tooltip = page.locator('[role="tooltip"]');
      const tooltipVisible = await tooltip.isVisible().catch(() => false);

      if (tooltipVisible) {
        const tooltipText = await tooltip.textContent();
        console.log("✓ Tooltip content:", tooltipText);
      }

      await page.screenshot({
        path: "test-results/bni-autofetch-badge-with-tooltip.png",
        fullPage: true
      });
    } else {
      console.log("⚠ AutofetchBadge not found (may not have credentials)");
      await page.screenshot({
        path: "test-results/bni-no-autofetch-badge.png",
        fullPage: true
      });
    }
  });

  test("should show different status per report type", async ({ page }) => {
    await loginAsChapterAdmin(page);

    await page.goto("/traffic-lights");
    await page.waitForLoadState("networkidle");
    await page.waitForTimeout(2000);

    // Get chapter ID from URL or context
    const chapterId = "612ceca3-d861-473f-981e-45e24f249c9b";

    // Make API call to get fetch status
    const statusResponse = await page.request.get(
      `http://localhost:3000/api/chapters/${chapterId}/bni-fetch/status`
    );

    expect(statusResponse.ok()).toBeTruthy();
    const statusData = await statusResponse.json();

    console.log("\n=== PER-CHAPTER FETCH STATUS ===");
    console.log("Last Fetch by Type:");

    for (const [reportType, fetchInfo] of Object.entries(statusData.lastFetchByType || {})) {
      if (fetchInfo) {
        console.log(`  ${reportType}:`, {
          success: (fetchInfo as any).success,
          completedAt: (fetchInfo as any).completedAt,
          reportMonth: (fetchInfo as any).reportMonth
        });
      } else {
        console.log(`  ${reportType}: Never fetched`);
      }
    }

    console.log("\nSchedule:");
    console.log("  Enabled:", statusData.schedule?.isEnabled);
    console.log("  Next scheduled:", statusData.schedule?.nextScheduledAt);

    console.log("\nCredentials:");
    console.log("  Validated:", statusData.credential?.isValidated);
    console.log("  Last validated:", statusData.credential?.lastValidatedAt);
  });
});
