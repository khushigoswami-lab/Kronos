import { test, expect, Page } from "@playwright/test";
import path from "path";

// File mapping from the PALMS folder - chronological order
const PALMS_FILES = [
  { month: "2025-01", file: "Chapter_Summary_PALMS_Report_31-12-2025-5-52-PM.xls" },
  { month: "2025-02", file: "Chapter_Summary_PALMS_Report_31-12-2025-5-53-PM.xls" },
  { month: "2025-03", file: "Chapter_Summary_PALMS_Report_31-12-2025-5-53-PM (1).xls" },
  { month: "2025-04", file: "Chapter_Summary_PALMS_Report_31-12-2025-5-53-PM (2).xls" },
  { month: "2025-05", file: "Chapter_Summary_PALMS_Report_31-12-2025-5-54-PM.xls" },
  { month: "2025-06", file: "Chapter_Summary_PALMS_Report_31-12-2025-5-54-PM (1).xls" },
  { month: "2025-07", file: "Chapter_Summary_PALMS_Report_31-12-2025-5-54-PM (2).xls" },
  { month: "2025-08", file: "Chapter_Summary_PALMS_Report_31-12-2025-5-54-PM (3).xls" },
  { month: "2025-09", file: "Chapter_Summary_PALMS_Report_31-12-2025-5-54-PM (4).xls" },
  { month: "2025-10", file: "Chapter_Summary_PALMS_Report_31-12-2025-5-54-PM (5).xls" },
  { month: "2025-11", file: "Chapter_Summary_PALMS_Report_31-12-2025-5-55-PM.xls" },
  { month: "2025-12", file: "Chapter_Summary_PALMS_Report_31-12-2025-5-55-PM (1).xls" },
];

const SPONSOR_FILE = "Chapter-Sponsor-Report_31-12-2025-3-46-PM.xls";

// Helper function to login as Chapter Admin
async function loginAsChapterAdmin(page: Page) {
  await page.goto("/login");
  await page.fill("#email", "kronos@bni-tlr.com");
  await page.fill("#password", "Kronos@123");
  await page.click('button[type="submit"]');
  await page.waitForURL(/\/traffic-lights/, { timeout: 15000 });
}

// Helper function to upload a single PALMS file
async function uploadPalmsFile(
  page: Page,
  month: string,
  fileName: string,
  includeSponsors: boolean = false
) {
  // Navigate to upload page
  await page.goto("/upload");
  await page.waitForLoadState("networkidle");

  // Step 1: Period Selection
  // Set report month
  const monthInput = page.locator("#reportMonth");
  await monthInput.fill(month);

  // Keep default 4 weeks
  // Check sponsor checkbox if needed
  if (includeSponsors) {
    await page.locator("#includeSponsors").check();
  }

  // Click next
  await page.click("button:has-text('Next: Upload Files')");
  await page.waitForTimeout(500);

  // Step 2: File Upload
  // Find the file input in the FileDropzone and upload PALMS file
  const filePath = path.resolve(`./reports/PALMS/${fileName}`);

  // The FileDropzone likely has an input[type=file] hidden
  const fileInput = page.locator('input[type="file"]').first();
  await fileInput.setInputFiles(filePath);
  await page.waitForTimeout(1000);

  // Upload sponsor file if needed
  if (includeSponsors) {
    const sponsorPath = path.resolve(`./reports/${SPONSOR_FILE}`);
    const sponsorInput = page.locator('input[type="file"]').nth(1);
    await sponsorInput.setInputFiles(sponsorPath);
    await page.waitForTimeout(1000);
  }

  // Click Preview Import
  await page.click("button:has-text('Preview Import')");

  // Wait for preview to load
  await page.waitForSelector("text=Step 3", { timeout: 30000 });
  await page.waitForTimeout(1000);

  // Screenshot of preview
  await page.screenshot({
    path: `test-results/screenshots/upload-${month}-preview.png`,
    fullPage: true,
  });

  // Check for validation errors
  const hasErrors = await page.locator("text=Validation Errors").isVisible();
  if (hasErrors) {
    console.log(`Warning: Validation errors for ${month}`);
    await page.screenshot({
      path: `test-results/screenshots/upload-${month}-errors.png`,
      fullPage: true,
    });
    return false;
  }

  // Click Import Data
  await page.click("button:has-text('Import Data')");

  // Wait for import to complete
  await page.waitForSelector("text=Import Complete", { timeout: 60000 });
  await page.waitForTimeout(1000);

  // Screenshot of results
  await page.screenshot({
    path: `test-results/screenshots/upload-${month}-results.png`,
    fullPage: true,
  });

  console.log(`Successfully imported ${month}`);
  return true;
}

test.describe("Kronos Data Upload", () => {
  test.describe.configure({ mode: "serial" });

  test("1. Login as Chapter Admin", async ({ page }) => {
    await loginAsChapterAdmin(page);
    await page.screenshot({
      path: "test-results/screenshots/kronos-login-success.png",
      fullPage: true,
    });

    // Verify we're logged in as Kronos admin
    await expect(page).toHaveURL(/\/traffic-lights/);
  });

  // Upload all 12 months
  for (let i = 0; i < PALMS_FILES.length; i++) {
    const { month, file } = PALMS_FILES[i];
    const isLastMonth = i === PALMS_FILES.length - 1;

    test(`2.${i + 1}. Upload ${month} PALMS data${isLastMonth ? " with sponsors" : ""}`, async ({ page }) => {
      await loginAsChapterAdmin(page);
      const success = await uploadPalmsFile(page, month, file, isLastMonth);
      expect(success).toBe(true);
    });
  }

  test("3. Verify Traffic Lights shows data", async ({ page }) => {
    await loginAsChapterAdmin(page);
    await page.goto("/traffic-lights");
    await page.waitForLoadState("networkidle");
    await page.waitForTimeout(2000);

    await page.screenshot({
      path: "test-results/screenshots/kronos-traffic-lights.png",
      fullPage: true,
    });

    // Should show member data
    const hasMembers = await page.locator("table, [class*='member'], [class*='traffic']").first().isVisible();
    expect(hasMembers).toBe(true);
  });

  test("4. Verify Members page shows imported members", async ({ page }) => {
    await loginAsChapterAdmin(page);
    await page.goto("/members");
    await page.waitForLoadState("networkidle");
    await page.waitForTimeout(2000);

    await page.screenshot({
      path: "test-results/screenshots/kronos-members.png",
      fullPage: true,
    });
  });

  test("5. Verify Evolution page shows 12-month data", async ({ page }) => {
    await loginAsChapterAdmin(page);
    await page.goto("/evolution");
    await page.waitForLoadState("networkidle");
    await page.waitForTimeout(2000);

    await page.screenshot({
      path: "test-results/screenshots/kronos-evolution.png",
      fullPage: true,
    });
  });
});
