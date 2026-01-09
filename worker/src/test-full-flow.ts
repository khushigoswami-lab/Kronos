/**
 * Full Flow Test: Download → Import → Scoring
 *
 * This script tests the complete data flow:
 * 1. Reads downloaded HTML reports from worker/reports/
 * 2. Imports them via the Import API
 * 3. Runs scoring calculation
 * 4. Displays results
 *
 * Prerequisites:
 * - Database must be running and migrated
 * - A chapter must exist with members
 * - Downloaded HTML files in worker/reports/
 *
 * Run with: npx ts-node src/test-full-flow.ts
 */

import "dotenv/config";
import * as fs from "fs/promises";
import * as path from "path";

// Configuration - update these for your environment
const API_BASE_URL = process.env.API_URL || "http://localhost:3000";
const CHAPTER_ID = process.env.CHAPTER_ID || ""; // Will be fetched from DB if empty

interface ImportResult {
  success: boolean;
  importBatchId: string;
  reportMonth: string;
  membersProcessed: number;
  membersMatched: number;
  membersUnmatched: number;
  unmatchedNames: string[];
  dataImported: {
    fromPalms: number;
    fromSlips: number;
    sponsorsUpdated: number;
  };
  scoresRecalculated: number;
  errors: string[];
}

interface ScoreResult {
  success: number;
  noData: number;
  failed: number;
}

async function getChapterId(): Promise<string> {
  if (CHAPTER_ID) return CHAPTER_ID;

  // Try to get from database via API
  try {
    const response = await fetch(`${API_BASE_URL}/api/chapters`);
    if (response.ok) {
      const data = await response.json();
      if (data.chapters && data.chapters.length > 0) {
        return data.chapters[0].id;
      }
    }
  } catch {
    // Fall through to manual entry
  }

  console.error("No chapter ID configured. Set CHAPTER_ID env variable or ensure chapters exist.");
  process.exit(1);
}

async function findReportFiles(): Promise<{ name: string; path: string; month: string }[]> {
  const reportsDir = path.join(__dirname, "..", "reports");
  const files: { name: string; path: string; month: string }[] = [];

  try {
    const dirFiles = await fs.readdir(reportsDir);
    for (const file of dirFiles) {
      if (file.startsWith("palms-") && file.endsWith(".html")) {
        // Extract month from filename: palms-2025-08.html → 2025-08
        const monthMatch = file.match(/palms-(\d{4}-\d{2})\.html/);
        if (monthMatch) {
          files.push({
            name: file,
            path: path.join(reportsDir, file),
            month: monthMatch[1],
          });
        }
      }
    }
  } catch (err) {
    console.error("Error reading reports directory:", err);
  }

  // Sort by month
  files.sort((a, b) => a.month.localeCompare(b.month));
  return files;
}

async function importReport(
  chapterId: string,
  filePath: string,
  reportMonth: string,
  authToken?: string
): Promise<ImportResult | null> {
  try {
    const fileContent = await fs.readFile(filePath);
    const blob = new Blob([fileContent], { type: "text/html" });

    const formData = new FormData();
    formData.append("file", blob, `palms-${reportMonth}.html`);
    formData.append("reportType", "PALMS");

    const headers: Record<string, string> = {};
    if (authToken) {
      headers["Authorization"] = `Bearer ${authToken}`;
    }

    const response = await fetch(
      `${API_BASE_URL}/api/chapters/${chapterId}/import`,
      {
        method: "POST",
        headers,
        body: formData,
      }
    );

    if (!response.ok) {
      const error = await response.text();
      console.error(`  ✗ Import failed: ${response.status} - ${error}`);
      return null;
    }

    const result = await response.json();
    return result.data as ImportResult;
  } catch (err) {
    console.error(`  ✗ Import error:`, err);
    return null;
  }
}

async function calculateScores(
  chapterId: string,
  month: string,
  authToken?: string
): Promise<ScoreResult | null> {
  try {
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
    };
    if (authToken) {
      headers["Authorization"] = `Bearer ${authToken}`;
    }

    // Note: This endpoint may not exist - we may need to use direct DB access
    const response = await fetch(
      `${API_BASE_URL}/api/chapters/${chapterId}/scores/calculate`,
      {
        method: "POST",
        headers,
        body: JSON.stringify({ month }),
      }
    );

    if (!response.ok) {
      // If endpoint doesn't exist, return null (we'll handle scoring differently)
      return null;
    }

    return await response.json();
  } catch {
    return null;
  }
}

async function main() {
  console.log("=".repeat(70));
  console.log("BNI Report Full Flow Test");
  console.log("Download → Import → Scoring");
  console.log("=".repeat(70));
  console.log();

  // Check API availability
  console.log("Step 1: Checking API availability...");
  try {
    const healthCheck = await fetch(`${API_BASE_URL}/api/health`);
    if (!healthCheck.ok) {
      console.error(`  ✗ API not available at ${API_BASE_URL}`);
      console.log("\nPlease start the Next.js dev server:");
      console.log("  cd .. && npm run dev");
      console.log("\nOr update API_URL in your .env file.");
      process.exit(1);
    }
    console.log(`  ✓ API available at ${API_BASE_URL}`);
  } catch (err) {
    console.error(`  ✗ Cannot connect to API at ${API_BASE_URL}`);
    console.log("\nPlease start the Next.js dev server:");
    console.log("  cd .. && npm run dev");
    process.exit(1);
  }
  console.log();

  // Get chapter ID
  console.log("Step 2: Getting chapter ID...");
  const chapterId = await getChapterId();
  console.log(`  ✓ Using chapter: ${chapterId}`);
  console.log();

  // Find report files
  console.log("Step 3: Finding downloaded reports...");
  const reports = await findReportFiles();
  if (reports.length === 0) {
    console.error("  ✗ No PALMS reports found in worker/reports/");
    console.log("\nPlease download reports first:");
    console.log("  npx ts-node src/batch-download.ts");
    process.exit(1);
  }
  console.log(`  ✓ Found ${reports.length} reports:`);
  for (const report of reports) {
    const stats = await fs.stat(report.path);
    console.log(`    - ${report.month}: ${report.name} (${Math.round(stats.size / 1024)}KB)`);
  }
  console.log();

  // Import each report
  console.log("Step 4: Importing reports...");
  console.log("-".repeat(70));
  const importResults: { month: string; result: ImportResult | null }[] = [];

  for (const report of reports) {
    console.log(`\n  Importing ${report.month}...`);

    const result = await importReport(chapterId, report.path, report.month);
    importResults.push({ month: report.month, result });

    if (result) {
      console.log(`    ✓ Success: ${result.membersMatched}/${result.membersProcessed} members matched`);
      if (result.membersUnmatched > 0) {
        console.log(`    ⚠ Unmatched: ${result.unmatchedNames.slice(0, 3).join(", ")}${result.unmatchedNames.length > 3 ? "..." : ""}`);
      }
      console.log(`    Data imported: PALMS=${result.dataImported.fromPalms}, Slips=${result.dataImported.fromSlips}, Sponsors=${result.dataImported.sponsorsUpdated}`);
    }
  }
  console.log();

  // Summary
  console.log("=".repeat(70));
  console.log("Import Summary");
  console.log("-".repeat(70));

  let totalSuccess = 0;
  let totalFailed = 0;
  let totalMatched = 0;
  let totalUnmatched = 0;

  for (const { month, result } of importResults) {
    if (result) {
      totalSuccess++;
      totalMatched += result.membersMatched;
      totalUnmatched += result.membersUnmatched;
      console.log(`  ${month}: ✓ ${result.membersMatched} matched, ${result.membersUnmatched} unmatched`);
    } else {
      totalFailed++;
      console.log(`  ${month}: ✗ Failed`);
    }
  }

  console.log("-".repeat(70));
  console.log(`  Total: ${totalSuccess} imported, ${totalFailed} failed`);
  console.log(`  Members: ${totalMatched} matched, ${totalUnmatched} unmatched`);
  console.log("=".repeat(70));
  console.log();

  // Calculate scores
  console.log("Step 5: Calculating scores...");
  console.log("-".repeat(70));

  // For now, just indicate that scoring should be triggered via the UI or API
  console.log("  Note: Score calculation can be triggered via:");
  console.log("    1. Admin UI: Go to chapter dashboard → Recalculate Scores");
  console.log("    2. API: POST /api/chapters/{id}/scores/calculate");
  console.log("    3. Import triggers automatic recalculation");
  console.log();

  // Try to calculate scores (endpoint may not exist)
  const latestMonth = reports[reports.length - 1]?.month;
  if (latestMonth) {
    console.log(`  Attempting to calculate scores for ${latestMonth}...`);
    const scoreResult = await calculateScores(chapterId, latestMonth);
    if (scoreResult) {
      console.log(`    ✓ Scores calculated: ${scoreResult.success} success, ${scoreResult.noData} no data, ${scoreResult.failed} failed`);
    } else {
      console.log("    ⚠ Score calculation endpoint not available (scores may auto-calculate on import)");
    }
  }

  console.log();
  console.log("=".repeat(70));
  console.log("Test Complete!");
  console.log("=".repeat(70));
  console.log();
  console.log("Next steps:");
  console.log("  1. View scores in the UI at: http://localhost:3000/admin");
  console.log("  2. Check the Traffic Light Report");
  console.log("  3. View individual member scores");
}

main().catch((err) => {
  console.error("Fatal error:", err);
  process.exit(1);
});
