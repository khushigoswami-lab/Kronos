import { test, expect } from "@playwright/test";
import path from "path";

test.setTimeout(120000);

test.describe("PALMS Excel Upload Test", () => {
  test("should upload BNI Connect XML-based .xls file successfully", async ({ page }) => {
    console.log("Starting PALMS upload test...");

    // Step 1: Login as Admin
    await page.goto("/login");
    await page.fill("#email", "admin@bni-tlr.com");
    await page.fill("#password", "Admin123!");
    await page.click('button[type="submit"]');

    await page.waitForURL(/\/(traffic-lights|dashboard|admin)/, { timeout: 30000 });
    console.log("✅ Logged in successfully");

    // Step 2: Navigate to upload page
    await page.goto("/upload");
    await page.waitForLoadState("networkidle");
    console.log("✅ Navigated to upload page");

    await page.screenshot({ path: "test-results/palms-01-upload-page.png", fullPage: true });

    // Step 2.5: Select a chapter first
    const chapterSelector = page.locator('button:has-text("Select a chapter"), [role="combobox"]').first();
    await chapterSelector.click();
    await page.waitForTimeout(500);

    // Select Kronos chapter (or first available)
    const kronosOption = page.locator('text="Kronos"').first();
    if (await kronosOption.isVisible({ timeout: 2000 }).catch(() => false)) {
      await kronosOption.click();
    } else {
      // Click first available chapter
      const firstChapter = page.locator('[role="option"]').first();
      await firstChapter.click();
    }
    await page.waitForTimeout(1000);
    console.log("✅ Selected chapter");

    await page.screenshot({ path: "test-results/palms-02-chapter-selected.png", fullPage: true });

    // Step 3: Click on PALMS tab
    const palmsTab = page.locator('button:has-text("PALMS"), [role="tab"]:has-text("PALMS")');
    if (await palmsTab.isVisible({ timeout: 5000 }).catch(() => false)) {
      await palmsTab.click();
      await page.waitForTimeout(500);
      console.log("✅ Clicked PALMS tab");
    }

    await page.screenshot({ path: "test-results/palms-03-palms-tab.png", fullPage: true });

    // Step 4: Upload the Excel file
    const filePath = path.resolve("Chapter_Summary_PALMS_Report_08-01-2026-11-08-AM.xls");
    console.log("Uploading file:", filePath);

    // Set up network interception to capture API response
    const responsePromise = page.waitForResponse(resp =>
      resp.url().includes('/api/chapters/') && resp.url().includes('/import'),
      { timeout: 30000 }
    ).catch(() => null);

    // The file input exists but is invisible (opacity-0), set files directly
    const fileInput = page.locator('input[type="file"][accept=".xls,.xlsx"]').first();
    await fileInput.setInputFiles(filePath);
    console.log("✅ File selected");

    // Wait for API response
    const response = await responsePromise;
    if (response) {
      console.log("API Response status:", response.status());
      try {
        const body = await response.json();
        console.log("API Response body:", JSON.stringify(body, null, 2));
      } catch {
        console.log("API Response text:", await response.text().catch(() => "unable to read"));
      }
    } else {
      console.log("No API response captured");
    }

    // Wait for processing
    await page.waitForTimeout(5000);
    await page.screenshot({ path: "test-results/palms-04-after-upload.png", fullPage: true });

    // Step 5: Check for errors
    const errorText = await page.locator('text="Error Processing File"').count();
    const validationError = await page.locator('text="Validation error"').count();

    if (errorText > 0 || validationError > 0) {
      console.log("❌ Upload failed - found error message");
      await page.screenshot({ path: "test-results/palms-ERROR.png", fullPage: true });

      // Capture the error details - get all text from the error section
      const errorSection = await page.locator('.text-red-600, .text-destructive, [class*="error"]').allTextContents();
      console.log("Error section text:", errorSection);

      // Also check for any error message in the page
      const allText = await page.locator('body').textContent();
      const errorMatch = allText?.match(/error[:\s]+([^\n]+)/gi);
      console.log("Error messages found:", errorMatch);

      console.log("Page contains 'Error Processing File':", errorText > 0);
      console.log("Page contains 'Validation error':", validationError > 0);

      throw new Error("PALMS upload failed with validation error");
    }

    // Step 6: Check for success indicators
    const detectingText = await page.locator('text="Detecting"').count();
    const previewText = await page.locator('text="Preview"').count();
    const membersFound = await page.locator('text=/\\d+ members?/i').count();

    console.log("Detecting visible:", detectingText > 0);
    console.log("Preview visible:", previewText > 0);
    console.log("Members count visible:", membersFound > 0);

    await page.screenshot({ path: "test-results/palms-04-result.png", fullPage: true });

    // If we got to preview or see member count, it worked
    if (previewText > 0 || membersFound > 0) {
      console.log("✅ PALMS upload test PASSED - file parsed successfully");
    } else if (detectingText > 0) {
      // Still detecting, wait more
      await page.waitForTimeout(5000);
      await page.screenshot({ path: "test-results/palms-05-after-wait.png", fullPage: true });

      const finalErrorCheck = await page.locator('text="Error"').count();
      if (finalErrorCheck > 0) {
        throw new Error("PALMS upload failed after waiting");
      }
      console.log("✅ PALMS upload test PASSED - no errors detected");
    } else {
      console.log("✅ PALMS upload test PASSED - no errors detected");
    }
  });
});
