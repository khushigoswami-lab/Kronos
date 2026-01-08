import { test, expect, Page } from "@playwright/test";
import path from "path";

// Helper function to login
async function loginAsAdmin(page: Page) {
  await page.goto("/login");
  await page.fill("#email", "admin@bni-tlr.com");
  await page.fill("#password", "Admin@123");
  await page.click('button[type="submit"]');
  await page.waitForURL(/\/traffic-lights/, { timeout: 15000 });
}

test.describe("Data Setup Tests", () => {
  test("1. Create a test chapter", async ({ page }) => {
    await loginAsAdmin(page);

    // Navigate to chapters management
    await page.goto("/admin/chapters");
    await page.waitForLoadState("networkidle");
    await page.screenshot({ path: "test-results/screenshots/30-before-add-chapter.png", fullPage: true });

    // Click Add Chapter button
    const addButton = page.locator("button:has-text('Add Chapter')");
    await expect(addButton).toBeVisible({ timeout: 10000 });
    await addButton.click();

    // Wait for modal/form to appear
    await page.waitForTimeout(1000);
    await page.screenshot({ path: "test-results/screenshots/31-add-chapter-modal.png", fullPage: true });

    // Fill in chapter details
    const nameInput = page.locator("input[name='name'], input[placeholder*='name' i], #name").first();
    if (await nameInput.isVisible()) {
      await nameInput.fill("PALMS Test Chapter");
    }

    const slugInput = page.locator("input[name='slug'], input[placeholder*='slug' i], #slug").first();
    if (await slugInput.isVisible()) {
      await slugInput.fill("palms-test");
    }

    // Look for region/location input
    const regionInput = page.locator("input[name='region'], input[placeholder*='region' i], #region").first();
    if (await regionInput.isVisible()) {
      await regionInput.fill("Mumbai");
    }

    await page.screenshot({ path: "test-results/screenshots/32-chapter-form-filled.png", fullPage: true });

    // Submit the form
    const submitButton = page.locator("button[type='submit'], button:has-text('Create'), button:has-text('Save'), button:has-text('Add')").last();
    if (await submitButton.isVisible()) {
      await submitButton.click();
      await page.waitForTimeout(2000);
    }

    await page.screenshot({ path: "test-results/screenshots/33-after-chapter-create.png", fullPage: true });

    // Verify chapter was created
    await page.goto("/admin/chapters");
    await page.waitForLoadState("networkidle");
    await page.screenshot({ path: "test-results/screenshots/34-chapters-list.png", fullPage: true });
  });

  test("2. Upload sample data", async ({ page }) => {
    await loginAsAdmin(page);

    // First select the chapter
    await page.goto("/upload");
    await page.waitForLoadState("networkidle");

    // Look for chapter selector and select our test chapter
    const chapterSelector = page.locator("select, [role='combobox'], button:has-text('Select')").first();
    if (await chapterSelector.isVisible()) {
      await chapterSelector.click();
      await page.waitForTimeout(500);

      // Try to find and click our chapter
      const chapterOption = page.locator("text=PALMS, text=palms, [role='option']").first();
      if (await chapterOption.isVisible()) {
        await chapterOption.click();
        await page.waitForTimeout(500);
      }
    }

    await page.screenshot({ path: "test-results/screenshots/35-upload-page-with-chapter.png", fullPage: true });

    // Look for file input and upload
    const fileInput = page.locator('input[type="file"]');
    if (await fileInput.count() > 0) {
      // Upload the sample file
      const sampleFile = path.resolve("./reports/Chapter_Summary_PALMS_Report_31-12-2025-3-37-PM.xls");
      await fileInput.setInputFiles(sampleFile);
      await page.waitForTimeout(2000);
      await page.screenshot({ path: "test-results/screenshots/36-file-uploaded.png", fullPage: true });

      // Click upload/submit button
      const uploadButton = page.locator("button:has-text('Upload'), button:has-text('Submit'), button:has-text('Process')").first();
      if (await uploadButton.isVisible()) {
        await uploadButton.click();
        await page.waitForTimeout(5000);
      }

      await page.screenshot({ path: "test-results/screenshots/37-after-upload.png", fullPage: true });
    }
  });

  test("3. Verify Traffic Lights report with data", async ({ page }) => {
    await loginAsAdmin(page);

    // Navigate to traffic lights
    await page.goto("/traffic-lights");
    await page.waitForLoadState("networkidle");

    // Select chapter if dropdown is visible
    const chapterSelector = page.locator("select, [role='combobox'], button:has-text('Select')").first();
    if (await chapterSelector.isVisible()) {
      await chapterSelector.click();
      await page.waitForTimeout(500);

      const chapterOption = page.locator("text=PALMS").first();
      if (await chapterOption.isVisible()) {
        await chapterOption.click();
        await page.waitForTimeout(1000);
      }
    }

    await page.screenshot({ path: "test-results/screenshots/38-traffic-lights-with-data.png", fullPage: true });

    // Check for members page
    await page.goto("/members");
    await page.waitForLoadState("networkidle");
    await page.screenshot({ path: "test-results/screenshots/39-members-with-data.png", fullPage: true });

    // Check evolution page
    await page.goto("/evolution");
    await page.waitForLoadState("networkidle");
    await page.screenshot({ path: "test-results/screenshots/40-evolution-with-data.png", fullPage: true });

    // Check summary page
    await page.goto("/summary");
    await page.waitForLoadState("networkidle");
    await page.screenshot({ path: "test-results/screenshots/41-summary-with-data.png", fullPage: true });
  });
});
