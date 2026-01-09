/**
 * Batch download PALMS reports for multiple months
 *
 * Run with: npx ts-node src/batch-download.ts
 *
 * Environment variables (set in .env or shell):
 *   BNI_USERNAME - BNI Connect email
 *   BNI_PASSWORD - BNI Connect password
 *   BNI_MONTHS   - Comma-separated months (YYYY-MM), defaults to last 6 months
 */

import "dotenv/config";
import { chromium } from "playwright";
import { loginToBniConnect } from "./browser/bni-login";
import { downloadPalmsReport } from "./browser/report-download";
import * as fs from "fs/promises";
import * as path from "path";

const TEST_USERNAME = process.env.BNI_USERNAME || "";
const TEST_PASSWORD = process.env.BNI_PASSWORD || "";

// Default: last 6 months from current date
function getDefaultMonths(): string[] {
  const months: string[] = [];
  const now = new Date();

  for (let i = 0; i < 6; i++) {
    const date = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, "0");
    months.push(`${year}-${month}`);
  }

  return months.reverse(); // oldest first
}

function parseMonthsArg(): string[] {
  const monthsArg = process.env.BNI_MONTHS;
  if (monthsArg) {
    return monthsArg.split(",").map((m) => m.trim());
  }
  return getDefaultMonths();
}

async function batchDownload() {
  console.log("=".repeat(60));
  console.log("BNI PALMS Report Batch Download");
  console.log("=".repeat(60));
  console.log();

  if (!TEST_USERNAME || !TEST_PASSWORD) {
    console.log("Usage:");
    console.log("  $env:BNI_USERNAME = 'your@email.com'");
    console.log("  $env:BNI_PASSWORD = 'yourpass'");
    console.log("  $env:BNI_MONTHS = '2025-08,2025-09,2025-10'  # optional");
    console.log("  npx ts-node src/batch-download.ts");
    console.log();
    process.exit(1);
  }

  const months = parseMonthsArg();
  console.log(`Months to download: ${months.join(", ")}`);
  console.log();

  // Create output directory
  const outputDir = path.join(process.cwd(), "reports");
  await fs.mkdir(outputDir, { recursive: true });
  console.log(`Output directory: ${outputDir}`);
  console.log();

  // Launch browser
  const browser = await chromium.launch({
    headless: false,
    slowMo: 50,
  });

  const context = await browser.newContext({
    viewport: { width: 1280, height: 800 },
    acceptDownloads: true,
  });

  const page = await context.newPage();
  page.setDefaultTimeout(60000);

  try {
    // Login once
    console.log("Step 1: Logging in to BNI Connect...");
    const loginResult = await loginToBniConnect(page, TEST_USERNAME, TEST_PASSWORD);

    if (!loginResult.success) {
      console.log(`  ✗ Login failed: ${loginResult.error}`);
      throw new Error("Login failed");
    }
    console.log("  ✓ Login successful!");
    console.log();

    // Download each month
    const results: Array<{
      month: string;
      success: boolean;
      memberCount?: number;
      error?: string;
    }> = [];

    for (const month of months) {
      console.log(`Step 2: Downloading PALMS report for ${month}...`);

      try {
        const result = await downloadPalmsReport(page, month);

        if (result.success && result.htmlContent) {
          // Save raw HTML
          const htmlPath = path.join(outputDir, `palms-${month}.html`);
          await fs.writeFile(htmlPath, result.htmlContent);
          console.log(`  ✓ Saved: ${htmlPath}`);

          // Count members (excluding Visitors, BNI, Total rows)
          const memberCount = countMembers(result.htmlContent);
          console.log(`    Members found: ${memberCount}`);

          results.push({ month, success: true, memberCount });
        } else {
          console.log(`  ✗ Failed: ${result.error}`);
          results.push({ month, success: false, error: result.error });

          // Save screenshot on error
          const screenshotPath = path.join(outputDir, `error-${month}.png`);
          await page.screenshot({ path: screenshotPath, fullPage: true });
          console.log(`    Screenshot saved: ${screenshotPath}`);
        }
      } catch (err) {
        const errorMsg = err instanceof Error ? err.message : String(err);
        console.log(`  ✗ Error: ${errorMsg}`);
        results.push({ month, success: false, error: errorMsg });
      }

      console.log();

      // Small delay between reports to avoid rate limiting
      await new Promise((resolve) => setTimeout(resolve, 2000));
    }

    // Summary
    console.log("=".repeat(60));
    console.log("Download Summary");
    console.log("=".repeat(60));
    console.log();

    let totalMembers = 0;
    for (const r of results) {
      if (r.success) {
        console.log(`  ✓ ${r.month}: ${r.memberCount} members`);
        totalMembers += r.memberCount || 0;
      } else {
        console.log(`  ✗ ${r.month}: ${r.error}`);
      }
    }

    console.log();
    console.log(`Total successful: ${results.filter((r) => r.success).length}/${months.length}`);
    console.log(`Total members: ${totalMembers}`);
    console.log(`Output directory: ${outputDir}`);
    console.log();
  } catch (error) {
    console.error("Error during batch download:", error);
  } finally {
    console.log("Closing browser...");
    await browser.close();
  }
}

/**
 * Count member rows in HTML (excluding Visitors, BNI, Total)
 */
function countMembers(html: string): number {
  // Match member links (actual members have links to their profile)
  const memberLinkRegex = /operationsRegionMembershipViewMember/g;
  const matches = html.match(memberLinkRegex);
  return matches ? matches.length : 0;
}

// Run
batchDownload().catch(console.error);
