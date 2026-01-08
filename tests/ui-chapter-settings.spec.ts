import { test, expect, Page } from "@playwright/test";

test.setTimeout(60000);

async function loginAsChapterAdmin(page: Page) {
  await page.goto("/login");
  await page.fill("#email", "kronos@bni-tlr.com");
  await page.fill("#password", "Kronos@123");
  await page.click('button[type="submit"]');
  await page.waitForURL(/\/traffic-lights/, { timeout: 15000 });
}

test("Capture Chapter Settings tab", async ({ page }) => {
  await loginAsChapterAdmin(page);

  // Go to settings
  await page.goto("/settings");
  await page.waitForLoadState("networkidle");
  await page.waitForTimeout(1000);

  // Click on Chapter tab using role
  await page.getByRole("tab", { name: "Chapter" }).click();
  await page.waitForTimeout(2000);

  await page.screenshot({
    path: "test-results/ui-review/10b-chapter-settings.png",
    fullPage: true,
  });

  // Click on Scoring tab
  await page.getByRole("tab", { name: "Scoring" }).click();
  await page.waitForTimeout(2000);

  await page.screenshot({
    path: "test-results/ui-review/10c-scoring-settings.png",
    fullPage: true,
  });

  // Click on Import tab
  await page.getByRole("tab", { name: "Import" }).click();
  await page.waitForTimeout(2000);

  await page.screenshot({
    path: "test-results/ui-review/10d-import-settings.png",
    fullPage: true,
  });
});
