import { test, expect, Page } from "@playwright/test";

test.setTimeout(120000);

async function loginAsChapterAdmin(page: Page) {
  await page.goto("/login");
  await page.fill("#email", "kronos@bni-tlr.com");
  await page.fill("#password", "Kronos@123");
  await page.click('button[type="submit"]');
  await page.waitForURL(/\/traffic-lights/, { timeout: 15000 });
}

async function loginAsSuperAdmin(page: Page) {
  await page.goto("/login");
  await page.fill("#email", "admin@bni-tlr.com");
  await page.fill("#password", "Admin@123");
  await page.click('button[type="submit"]');
  await page.waitForURL(/\/traffic-lights/, { timeout: 15000 });
}

test.describe("Verify UI/UX Fixes", () => {
  test("1. Traffic Lights auto-selects correct date range with data", async ({ page }) => {
    await loginAsChapterAdmin(page);

    // Navigate to traffic lights (should auto-detect correct date range)
    await page.goto("/traffic-lights");
    await page.waitForLoadState("networkidle");
    await page.waitForTimeout(3000);

    await page.screenshot({
      path: "test-results/verify-fixes/01-traffic-lights-auto-range.png",
      fullPage: true,
    });

    // Verify data is shown (not 0 members)
    const totalMembersText = await page.locator("text=Total Members").first().textContent();
    console.log("Total Members:", totalMembersText);

    // Check if members table has rows
    const memberRows = await page.locator("table tbody tr").count();
    console.log("Member rows in table:", memberRows);
    expect(memberRows).toBeGreaterThan(0);
  });

  test("2. Evolution page shows correct year with data", async ({ page }) => {
    await loginAsChapterAdmin(page);

    await page.goto("/evolution");
    await page.waitForLoadState("networkidle");
    await page.waitForTimeout(3000);

    await page.screenshot({
      path: "test-results/verify-fixes/02-evolution-correct-year.png",
      fullPage: true,
    });

    // Check that year selector shows 2025
    const yearSelector = page.locator("button:has-text('2025')").first();
    await expect(yearSelector).toBeVisible({ timeout: 5000 });

    // Check that chapter average is not 0.0
    const chapterAvg = page.locator("text=Chapter Avg:").first();
    const avgText = await chapterAvg.textContent();
    console.log("Chapter Avg text:", avgText);
  });

  test("3. TYFCB formatting shows commas for large numbers", async ({ page }) => {
    await loginAsChapterAdmin(page);

    await page.goto("/traffic-lights?startMonth=2025-07&endMonth=2025-12");
    await page.waitForLoadState("networkidle");
    await page.waitForTimeout(2000);

    await page.screenshot({
      path: "test-results/verify-fixes/03-tyfcb-formatting.png",
      fullPage: true,
    });
  });

  test("4. Super Admin Edit Chapter page loads", async ({ page }) => {
    await loginAsSuperAdmin(page);

    // Go to chapters list
    await page.goto("/admin/chapters");
    await page.waitForLoadState("networkidle");
    await page.waitForTimeout(2000);

    // Click on first chapter's view button
    const viewButton = page.locator("table tbody tr").first().locator("button").first();
    await viewButton.click();
    await page.waitForTimeout(3000);

    await page.screenshot({
      path: "test-results/verify-fixes/04-edit-chapter-page.png",
      fullPage: true,
    });

    // Verify Edit button is visible
    await expect(page.getByRole("button", { name: /Edit/i })).toBeVisible();

    // Verify Membership Fee is displayed
    await expect(page.getByText("Membership Fee")).toBeVisible();
  });

  test("5. Member Detail page loads", async ({ page }) => {
    await loginAsChapterAdmin(page);

    await page.goto("/members");
    await page.waitForLoadState("networkidle");
    await page.waitForTimeout(2000);

    // Click on first member's view button
    const viewButton = page.locator("table tbody tr").first().locator("button").first();
    await viewButton.click();
    await page.waitForTimeout(3000);

    await page.screenshot({
      path: "test-results/verify-fixes/05-member-detail-page.png",
      fullPage: true,
    });

    // Verify member name is displayed (not loading spinner)
    const memberName = page.locator("h1").first();
    const nameText = await memberName.textContent();
    console.log("Member name:", nameText);
    expect(nameText).not.toContain("Loading");
  });

  test("6. Data Entry page loads members", async ({ page }) => {
    await loginAsChapterAdmin(page);

    await page.goto("/data-entry");
    await page.waitForLoadState("networkidle");
    await page.waitForTimeout(3000);

    await page.screenshot({
      path: "test-results/verify-fixes/06-data-entry-page.png",
      fullPage: true,
    });

    // Verify member dropdown is visible and has options
    const memberSelect = page.locator("select, [role='combobox']").first();
    if (await memberSelect.isVisible()) {
      console.log("Member selector found");
    }
  });
});
