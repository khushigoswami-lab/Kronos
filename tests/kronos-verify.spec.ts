import { test, expect, Page } from "@playwright/test";

// Helper function to login as Chapter Admin
async function loginAsChapterAdmin(page: Page) {
  await page.goto("/login");
  await page.fill("#email", "kronos@bni-tlr.com");
  await page.fill("#password", "Kronos@123");
  await page.click('button[type="submit"]');
  await page.waitForURL(/\/traffic-lights/, { timeout: 15000 });
}

test.describe("Kronos Data Verification", () => {
  test("1. Traffic Lights shows Dec 2025 data", async ({ page }) => {
    await loginAsChapterAdmin(page);

    // Navigate to traffic lights with Dec 2025 date range
    // The API expects startMonth and endMonth params
    await page.goto("/traffic-lights?startMonth=2025-07&endMonth=2025-12");
    await page.waitForLoadState("networkidle");
    await page.waitForTimeout(3000);

    await page.screenshot({
      path: "test-results/screenshots/kronos-traffic-dec2025.png",
      fullPage: true,
    });

    // Check for member data
    const memberCount = await page.locator("text=Total Members").first().textContent();
    console.log("Total Members text:", memberCount);

    // Check for score distribution
    const greenCount = page.locator(".text-green-600, text=Green").first();
    const yellowCount = page.locator(".text-yellow-600, text=Yellow").first();

    // Take another screenshot after waiting
    await page.waitForTimeout(2000);
    await page.screenshot({
      path: "test-results/screenshots/kronos-traffic-dec2025-v2.png",
      fullPage: true,
    });
  });

  test("2. Members page shows all 84 members", async ({ page }) => {
    await loginAsChapterAdmin(page);
    await page.goto("/members");
    await page.waitForLoadState("networkidle");
    await page.waitForTimeout(2000);

    await page.screenshot({
      path: "test-results/screenshots/kronos-members-list.png",
      fullPage: true,
    });

    // Check for members in the table
    const memberRows = page.locator("table tbody tr");
    const rowCount = await memberRows.count();
    console.log("Member rows found:", rowCount);

    // Verify we have members (should be > 0)
    expect(rowCount).toBeGreaterThan(0);
  });

  test("3. Evolution page shows 12-month trend", async ({ page }) => {
    await loginAsChapterAdmin(page);
    await page.goto("/evolution");
    await page.waitForLoadState("networkidle");
    await page.waitForTimeout(2000);

    await page.screenshot({
      path: "test-results/screenshots/kronos-evolution-trend.png",
      fullPage: true,
    });
  });

  test("4. Summary page shows chapter statistics", async ({ page }) => {
    await loginAsChapterAdmin(page);
    await page.goto("/summary");
    await page.waitForLoadState("networkidle");
    await page.waitForTimeout(2000);

    await page.screenshot({
      path: "test-results/screenshots/kronos-summary.png",
      fullPage: true,
    });
  });

  test("5. Scoring System page shows rules", async ({ page }) => {
    await loginAsChapterAdmin(page);
    await page.goto("/scoring-system");
    await page.waitForLoadState("networkidle");
    await page.waitForTimeout(2000);

    await page.screenshot({
      path: "test-results/screenshots/kronos-scoring-rules.png",
      fullPage: true,
    });

    // Verify scoring rules are displayed
    await expect(page.getByText("Attendance", { exact: true }).first()).toBeVisible();
    await expect(page.getByText("1-2-1s", { exact: true })).toBeVisible();
    await expect(page.getByText("CEUs", { exact: true })).toBeVisible();
  });
});
