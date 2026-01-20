import { test, expect, Page } from "@playwright/test";

test.setTimeout(180000); // 3 minutes timeout

// Login as Super Admin and select first available chapter
async function loginAndSelectChapter(page: Page) {
  await page.goto("/login");
  await page.fill("#email", "admin@bni-tlr.com");
  await page.fill("#password", "Admin123!");
  await page.click('button[type="submit"]');
  await page.waitForURL(/\/traffic-lights/, { timeout: 15000 });

  // Wait for page to load
  await page.waitForLoadState("networkidle");
  await page.waitForTimeout(1000);

  // Get list of chapters from API and set first one in sessionStorage
  const chapters = await page.evaluate(async () => {
    const response = await fetch("/api/chapters");
    const data = await response.json();
    if (data.data && data.data.length > 0) {
      const chapterId = data.data[0].id;
      sessionStorage.setItem("selectedChapterId", chapterId);
      return data.data;
    }
    return [];
  });

  console.log(`Found ${chapters.length} chapters, selected first one`);

  // Reload to apply chapter selection
  await page.reload();
  await page.waitForLoadState("networkidle");
  await page.waitForTimeout(1000);
}

test.describe("Evolution Page Responsive Screenshots", () => {
  test("Desktop viewport (1440px)", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await loginAndSelectChapter(page);

    await page.goto("/evolution");
    await page.waitForLoadState("networkidle");
    await page.waitForTimeout(2000);

    // Verify table headers are visible
    await expect(page.getByRole("columnheader", { name: "Member" })).toBeVisible({ timeout: 10000 });
    await expect(page.getByRole("columnheader", { name: "Avg" })).toBeVisible();
    await expect(page.getByRole("columnheader", { name: "Trend" })).toBeVisible();

    // Verify data rows exist
    const memberRows = await page.locator("table tbody tr").count();
    expect(memberRows).toBeGreaterThan(0);

    await page.screenshot({
      path: "test-results/evolution-responsive/01-desktop-1440px.png",
      fullPage: true,
    });
  });

  test("Large desktop viewport (1920px)", async ({ page }) => {
    await page.setViewportSize({ width: 1920, height: 1080 });
    await loginAndSelectChapter(page);

    await page.goto("/evolution");
    await page.waitForLoadState("networkidle");
    await page.waitForTimeout(2000);

    // Verify table headers are visible
    await expect(page.getByRole("columnheader", { name: "Member" })).toBeVisible({ timeout: 10000 });
    await expect(page.getByRole("columnheader", { name: "Avg" })).toBeVisible();

    // Verify data rows exist
    const memberRows = await page.locator("table tbody tr").count();
    expect(memberRows).toBeGreaterThan(0);

    await page.screenshot({
      path: "test-results/evolution-responsive/02-desktop-1920px.png",
      fullPage: true,
    });
  });

  test("Tablet viewport (768px)", async ({ page }) => {
    await page.setViewportSize({ width: 768, height: 1024 });
    await loginAndSelectChapter(page);

    await page.goto("/evolution");
    await page.waitForLoadState("networkidle");
    await page.waitForTimeout(2000);

    // Verify page heading
    await expect(page.getByRole("heading", { name: /Evolution Report/i })).toBeVisible({ timeout: 10000 });

    // Verify table headers are visible
    await expect(page.getByRole("columnheader", { name: "Member" })).toBeVisible();
    await expect(page.getByRole("columnheader", { name: "Avg" })).toBeVisible();

    // Verify data rows exist
    const memberRows = await page.locator("table tbody tr").count();
    expect(memberRows).toBeGreaterThan(0);

    await page.screenshot({
      path: "test-results/evolution-responsive/03-tablet-768px.png",
      fullPage: true,
    });
  });

  test("Mobile viewport (375px)", async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 667 });
    await loginAndSelectChapter(page);

    await page.goto("/evolution");
    await page.waitForLoadState("networkidle");
    await page.waitForTimeout(2000);

    // Verify page heading
    await expect(page.getByRole("heading", { name: /Evolution Report/i })).toBeVisible({ timeout: 10000 });

    // Verify table headers are visible (may need horizontal scroll)
    await expect(page.getByRole("columnheader", { name: "Member" })).toBeVisible();

    // Verify data rows exist
    const memberRows = await page.locator("table tbody tr").count();
    expect(memberRows).toBeGreaterThan(0);

    await page.screenshot({
      path: "test-results/evolution-responsive/04-mobile-375px.png",
      fullPage: true,
    });
  });
});

test.describe("Evolution Page Table Alignment Check", () => {
  test("Verify table structure on desktop", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await loginAndSelectChapter(page);

    await page.goto("/evolution");
    await page.waitForLoadState("networkidle");
    await page.waitForTimeout(2000);

    // Check all table headers exist
    await expect(page.getByRole("columnheader", { name: "Member" })).toBeVisible({ timeout: 10000 });
    await expect(page.getByRole("columnheader", { name: "Avg" })).toBeVisible();
    await expect(page.getByRole("columnheader", { name: "Trend" })).toBeVisible();
    await expect(page.getByRole("columnheader", { name: "Jan" })).toBeVisible();

    // Verify data rows exist
    const memberRows = await page.locator("table tbody tr").count();
    expect(memberRows).toBeGreaterThan(0);
    console.log(`Table has ${memberRows} member rows`);

    // Take focused screenshot of just the table
    const tableContainer = page.locator(".overflow-x-auto").first();
    if (await tableContainer.isVisible()) {
      await tableContainer.screenshot({
        path: "test-results/evolution-responsive/05-table-alignment-check.png",
      });
    }
  });
});
