/**
 * Development test script for Sponsor Report
 *
 * Run with: npx ts-node src/test-sponsor.ts
 */

import "dotenv/config";
import { chromium } from "playwright";
import { loginToBniConnect } from "./browser/bni-login";
import { downloadSponsorReport } from "./browser/report-download";
import * as fs from "fs/promises";

const TEST_USERNAME = process.env.BNI_USERNAME || "";
const TEST_PASSWORD = process.env.BNI_PASSWORD || "";
// Default to 6 months ago to get historical data
const getDefaultMonth = () => {
  const date = new Date();
  date.setMonth(date.getMonth() - 6);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
};
const TEST_MONTH = process.env.BNI_MONTH || getDefaultMonth();

async function testSponsorReport() {
  console.log("=".repeat(60));
  console.log("BNI Sponsor Report Test");
  console.log("=".repeat(60));
  console.log();

  if (!TEST_USERNAME || !TEST_PASSWORD) {
    console.log("Usage:");
    console.log("  Set BNI_USERNAME and BNI_PASSWORD in .env file");
    console.log("  Optional: BNI_MONTH=2026-01 (YYYY-MM)");
    console.log("  npx ts-node src/test-sponsor.ts");
    console.log();
    process.exit(1);
  }

  console.log(`Testing with month: ${TEST_MONTH}`);
  console.log();

  // Launch browser in headed mode for debugging
  const browser = await chromium.launch({
    headless: false,
    slowMo: 50,
  });

  const context = await browser.newContext({
    viewport: { width: 1280, height: 800 },
  });

  const page = await context.newPage();
  page.setDefaultTimeout(60000);

  try {
    // ================================================
    // TEST 1: Login
    // ================================================
    console.log("Step 1: Testing login...");

    const loginResult = await loginToBniConnect(page, TEST_USERNAME, TEST_PASSWORD);

    if (loginResult.success) {
      console.log("  ✓ Login successful!");
    } else {
      console.log(`  ✗ Login failed: ${loginResult.error}`);
      throw new Error("Login failed");
    }
    console.log();

    // ================================================
    // TEST 2: Fetch Sponsor Report
    // ================================================
    console.log("Step 2: Fetching Sponsor report...");

    const result = await downloadSponsorReport(page, TEST_MONTH);

    if (result.success) {
      console.log("  ✓ Sponsor report fetched!");
      console.log(`    HTML content length: ${result.htmlContent?.length} characters`);
      console.log(`    File name: ${result.fileName}`);

      // Save the HTML file locally for inspection
      if (result.htmlContent) {
        const filename = result.fileName || "sponsor-report.html";
        await fs.writeFile(filename, result.htmlContent);
        console.log(`    Saved to: ${filename}`);

        // Show first 1000 chars of content
        console.log();
        console.log("  Preview of HTML content:");
        console.log("  " + "-".repeat(50));
        const preview = result.htmlContent.substring(0, 1000);
        console.log("  " + preview.replace(/\n/g, "\n  "));
        console.log("  " + "-".repeat(50));
      }
    } else {
      console.log(`  ✗ Fetch failed: ${result.error}`);

      // Save screenshot for debugging
      const screenshotPath = `test-sponsor-error.png`;
      await page.screenshot({ path: screenshotPath, fullPage: true });
      console.log(`    Screenshot saved to: ${screenshotPath}`);
    }
    console.log();

    // ================================================
    // DONE
    // ================================================
    console.log("=".repeat(60));
    console.log("Test complete!");
    console.log("=".repeat(60));
  } catch (error) {
    console.error("Error during test:", error);
  } finally {
    console.log();
    console.log("Browser will close in 10 seconds...");
    await new Promise((resolve) => setTimeout(resolve, 10000));
    await browser.close();
  }
}

// Run the test
testSponsorReport().catch(console.error);
