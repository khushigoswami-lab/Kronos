/**
 * Development test script for Slips Audit report
 *
 * Run with: npx ts-node src/test-slips-audit.ts
 */

import "dotenv/config";
import { chromium } from "playwright";
import { loginToBniConnect } from "./browser/bni-login";
import { downloadSlipsAuditReport } from "./browser/report-download";
import * as fs from "fs/promises";

const TEST_USERNAME = process.env.BNI_USERNAME || "";
const TEST_PASSWORD = process.env.BNI_PASSWORD || "";
const TEST_MEETING_DATE = process.env.BNI_MEETING_DATE || null; // Optional: YYYY-MM-DD

async function testSlipsAudit() {
  console.log("=".repeat(60));
  console.log("BNI Slips Audit Report Test");
  console.log("=".repeat(60));
  console.log();

  if (!TEST_USERNAME || !TEST_PASSWORD) {
    console.log("Usage:");
    console.log("  Set BNI_USERNAME and BNI_PASSWORD in .env file");
    console.log("  Optional: BNI_MEETING_DATE=2026-01-08 (YYYY-MM-DD)");
    console.log("  npx ts-node src/test-slips-audit.ts");
    console.log();
    process.exit(1);
  }

  console.log(`Testing with meeting date: ${TEST_MEETING_DATE || "auto (most recent Wednesday)"}`);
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
    // TEST 2: Fetch Slips Audit Report
    // ================================================
    console.log("Step 2: Fetching Slips Audit report...");

    const result = await downloadSlipsAuditReport(page, TEST_MEETING_DATE);

    if (result.success) {
      console.log("  ✓ Slips Audit report fetched!");
      console.log(`    HTML content length: ${result.htmlContent?.length} characters`);
      console.log(`    File name: ${result.fileName}`);

      // Save the HTML file locally for inspection
      if (result.htmlContent) {
        const filename = result.fileName || "slips-audit.html";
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
      const screenshotPath = `test-slips-error.png`;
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
testSlipsAudit().catch(console.error);
