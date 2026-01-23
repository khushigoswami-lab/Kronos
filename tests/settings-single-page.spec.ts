import { test, expect, Page } from "@playwright/test";

test.setTimeout(60000);

async function loginAsChapterAdmin(page: Page) {
  await page.goto("/login");
  await page.fill("#email", "kronos@bni-tlr.com");
  await page.fill("#password", "Kronos@123");
  await page.click('button[type="submit"]');
  await page.waitForURL(/\/traffic-lights/, { timeout: 15000 });
}

test.describe("Settings - Single Page Layout", () => {
  test.afterEach(async ({ page, context }) => {
    await page.close();
    await context.close();
  });

  test("should display all three sections on one page without tabs", async ({ page }) => {
    // Login
    await loginAsChapterAdmin(page);

    // Navigate to Settings
    await page.goto("/settings");
    await page.waitForLoadState("networkidle");
    await page.waitForTimeout(2000);

    // Verify NO tabs exist
    const tabsList = await page.locator('[role="tablist"]').count();
    expect(tabsList).toBe(0);
    console.log("✓ No tab navigation found (expected)");

    // Verify all three section headers are visible
    const profileHeader = await page.locator('h2:has-text("Profile")').isVisible();
    expect(profileHeader).toBeTruthy();
    console.log("✓ Profile section header found");

    const chapterHeader = await page.locator('h2:has-text("Chapter Information")').isVisible();
    expect(chapterHeader).toBeTruthy();
    console.log("✓ Chapter Information section header found");

    const bniHeader = await page.locator('h2:has-text("BNI Automation")').isVisible();
    expect(bniHeader).toBeTruthy();
    console.log("✓ BNI Automation section header found");

    // Verify all three components are visible simultaneously
    const changePasswordBtn = await page.locator('button:has-text("Change Password")').isVisible();
    const chapterCard = await page.locator('text="Chapter Information"').first().isVisible();
    const bniCard = await page.locator('text="BNI Connect Automation"').isVisible();

    expect(changePasswordBtn).toBeTruthy();
    expect(chapterCard).toBeTruthy();
    expect(bniCard).toBeTruthy();

    console.log("✓ All three sections visible simultaneously on one page");

    // Take screenshot
    await page.screenshot({
      path: "test-results/settings-single-page-all-sections.png",
      fullPage: true
    });
    console.log("✓ Screenshot saved: settings-single-page-all-sections.png");

    console.log("\n=== SUCCESS ===");
    console.log("✅ Settings page successfully displays all sections without tabs");
    console.log("✅ Profile, Chapter, and BNI Automation are all visible on one scrollable page");
  });
});
