/**
 * Development test script for BNI automation
 *
 * Run with: npx ts-node src/test-dev.ts
 *
 * This script tests the login and PALMS report scraping in headed mode
 * so you can see what's happening.
 */

import { chromium } from "playwright";
import { loginToBniConnect } from "./browser/bni-login";
import { downloadPalmsReport } from "./browser/report-download";

// Test credentials - pass via env vars
const TEST_USERNAME = process.env.BNI_USERNAME || "";
const TEST_PASSWORD = process.env.BNI_PASSWORD || "";
const TEST_MONTH = process.env.BNI_MONTH || "2025-01"; // YYYY-MM format

async function testBniAutomation() {
  console.log("=".repeat(60));
  console.log("BNI Automation Test - View on Screen Mode");
  console.log("=".repeat(60));
  console.log();

  if (!TEST_USERNAME || !TEST_PASSWORD) {
    console.log("Usage:");
    console.log("  $env:BNI_USERNAME = 'your@email.com'");
    console.log("  $env:BNI_PASSWORD = 'yourpass'");
    console.log("  $env:BNI_MONTH = '2025-01'  # optional, defaults to 2025-01");
    console.log("  npx ts-node src/test-dev.ts");
    console.log();
    process.exit(1);
  }

  console.log(`Testing with month: ${TEST_MONTH}`);
  console.log();

  // Launch browser in headed mode for debugging
  const browser = await chromium.launch({
    headless: false, // Show browser window
    slowMo: 50, // Slow down actions slightly
  });

  const context = await browser.newContext({
    viewport: { width: 1280, height: 800 },
    acceptDownloads: true,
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
      console.log(`    Current URL: ${page.url()}`);
    } else {
      console.log(`  ✗ Login failed: ${loginResult.error}`);
      throw new Error("Login failed");
    }
    console.log();

    // ================================================
    // TEST 2: Fetch PALMS Report (View on Screen)
    // ================================================
    console.log("Step 2: Fetching PALMS report (View on Screen)...");
    console.log(`  Target month: ${TEST_MONTH}`);

    const result = await downloadPalmsReport(page, TEST_MONTH);

    if (result.success) {
      console.log("  ✓ PALMS report fetched!");
      console.log(`    HTML content length: ${result.htmlContent?.length} characters`);

      // Save the HTML file locally for inspection
      if (result.htmlContent) {
        const fs = await import("fs/promises");
        const filename = `test-palms-${TEST_MONTH}.html`;
        await fs.writeFile(filename, result.htmlContent);
        console.log(`    Saved to: ${filename}`);

        // Show first 500 chars of content
        console.log();
        console.log("  Preview of HTML content:");
        console.log("  " + "-".repeat(50));
        const preview = result.htmlContent.substring(0, 500);
        console.log("  " + preview.replace(/\n/g, "\n  "));
        console.log("  " + "-".repeat(50));
      }
    } else {
      console.log(`  ✗ Fetch failed: ${result.error}`);

      // Save screenshot for debugging
      const screenshotPath = `test-error-${TEST_MONTH}.png`;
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
    console.log("(Check the browser window to see the final state)");
    await new Promise((resolve) => setTimeout(resolve, 10000));
    await browser.close();
  }
}

// Run the test
testBniAutomation().catch(console.error);
