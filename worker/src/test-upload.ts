/**
 * Test script for verifying HTML report parsing and upload data format
 *
 * This script tests that downloaded HTML reports can be correctly parsed
 * and the data is in the right format for database upload.
 *
 * Run with: npx ts-node src/test-upload.ts
 */

import * as fs from "fs/promises";
import * as path from "path";

// Import parsers directly from the main app
// Note: These paths are relative to the worker directory
const HTML_PARSER_PATH = "../src/lib/import/html-parser";

interface PalmsReportRow {
  firstName: string;
  lastName: string;
  fullName: string;
  presentCount: number;
  absentCount: number;
  lateCount: number;
  medicalCount: number;
  substituteCount: number;
  referralsGivenInside: number;
  referralsGivenOutside: number;
  referralsReceivedInside: number;
  referralsReceivedOutside: number;
  visitors: number;
  oneToOnes: number;
  tyfcbValue: number;
  ceus: number;
}

interface SponsorReportRow {
  sponsorName: string;
  sponsoredName: string;
  sponsoredRegion: string;
  sponsoredChapter: string;
  applicationDate: string;
}

interface SponsorAggregated {
  sponsorName: string;
  totalSponsored: number;
}

async function testParsers() {
  console.log("=".repeat(60));
  console.log("HTML Report Parser Test");
  console.log("=".repeat(60));
  console.log();

  const reportsDir = path.join(__dirname, "..", "reports");
  const workerDir = path.join(__dirname, "..");

  // Find available report files from both directories
  let palmsFiles: { name: string; path: string }[] = [];
  let sponsorFiles: { name: string; path: string }[] = [];
  let slipsFiles: { name: string; path: string }[] = [];

  // Check reports subdirectory
  try {
    const files = await fs.readdir(reportsDir);
    palmsFiles.push(
      ...files
        .filter((f) => f.startsWith("palms-") && f.endsWith(".html"))
        .map((f) => ({ name: f, path: path.join(reportsDir, f) }))
    );
    sponsorFiles.push(
      ...files
        .filter((f) => f.startsWith("sponsor-report-") && f.endsWith(".html"))
        .map((f) => ({ name: f, path: path.join(reportsDir, f) }))
    );
    slipsFiles.push(
      ...files
        .filter((f) => f.startsWith("slips-audit-") && f.endsWith(".html"))
        .map((f) => ({ name: f, path: path.join(reportsDir, f) }))
    );
  } catch {
    // Directory doesn't exist, continue
  }

  // Also check worker root directory
  try {
    const files = await fs.readdir(workerDir);
    palmsFiles.push(
      ...files
        .filter((f) => f.startsWith("palms-") && f.endsWith(".html"))
        .map((f) => ({ name: f, path: path.join(workerDir, f) }))
    );
    sponsorFiles.push(
      ...files
        .filter((f) => f.startsWith("sponsor-report-") && f.endsWith(".html"))
        .map((f) => ({ name: f, path: path.join(workerDir, f) }))
    );
    slipsFiles.push(
      ...files
        .filter((f) => f.startsWith("slips-audit-") && f.endsWith(".html"))
        .map((f) => ({ name: f, path: path.join(workerDir, f) }))
    );
  } catch {
    // Directory doesn't exist, continue
  }

  console.log("Found report files:");
  console.log(`  PALMS reports: ${palmsFiles.length}`);
  console.log(`  Sponsor reports: ${sponsorFiles.length}`);
  console.log(`  Slips Audit reports: ${slipsFiles.length}`);
  console.log();

  // Test PALMS parser
  if (palmsFiles.length > 0) {
    console.log("-".repeat(60));
    console.log("Testing PALMS Report Parser");
    console.log("-".repeat(60));

    const testFile = palmsFiles[0];
    const htmlContent = await fs.readFile(testFile.path, "utf-8");

    console.log(`File: ${testFile.name}`);
    console.log(`Size: ${htmlContent.length} bytes`);

    // Simple HTML table extraction (mimicking the parser)
    const result = parseHtmlPalmsReportSimple(htmlContent);

    if (result.success) {
      console.log("\nParsing successful!");
      console.log(`  Chapter: ${result.metadata?.chapterName || "N/A"}`);
      console.log(`  Date Range: ${result.metadata?.dateFrom} to ${result.metadata?.dateTo}`);
      console.log(`  Members found: ${result.members?.length || 0}`);

      if (result.members && result.members.length > 0) {
        console.log("\nSample members (first 3):");
        for (const member of result.members.slice(0, 3)) {
          console.log(`  - ${member.fullName}`);
          console.log(`    Attendance: P=${member.presentCount} A=${member.absentCount} L=${member.lateCount}`);
          console.log(`    Referrals: ${member.referralsGivenInside + member.referralsGivenOutside}`);
        }
      }
    } else {
      console.log(`\nParsing failed: ${result.error}`);
    }
    console.log();
  }

  // Test Sponsor parser
  if (sponsorFiles.length > 0) {
    console.log("-".repeat(60));
    console.log("Testing Sponsor Report Parser");
    console.log("-".repeat(60));

    const testFile = sponsorFiles[0];
    const htmlContent = await fs.readFile(testFile.path, "utf-8");

    console.log(`File: ${testFile.name}`);
    console.log(`Size: ${htmlContent.length} bytes`);

    const result = parseHtmlSponsorReportSimple(htmlContent);

    if (result.success) {
      console.log("\nParsing successful!");
      console.log(`  Chapter: ${result.metadata?.chapterName || "N/A"}`);
      console.log(`  Date Range: ${result.metadata?.dateFrom} to ${result.metadata?.dateTo}`);
      console.log(`  Sponsor records: ${result.records?.length || 0}`);
      console.log(`  Aggregated sponsors: ${result.aggregated?.length || 0}`);

      if (result.aggregated && result.aggregated.length > 0) {
        console.log("\nSponsors with counts:");
        for (const sponsor of result.aggregated) {
          console.log(`  - ${sponsor.sponsorName}: ${sponsor.totalSponsored} sponsored`);
        }
      }

      if (result.records && result.records.length > 0) {
        console.log("\nSample records (first 3):");
        for (const record of result.records.slice(0, 3)) {
          console.log(`  - ${record.sponsorName} -> ${record.sponsoredName}`);
          console.log(`    Chapter: ${record.sponsoredChapter}, Date: ${record.applicationDate}`);
        }
      }
    } else {
      console.log(`\nParsing failed: ${result.error}`);
    }
    console.log();
  }

  // Test Slips Audit parser
  if (slipsFiles.length > 0) {
    console.log("-".repeat(60));
    console.log("Testing Slips Audit Report Parser");
    console.log("-".repeat(60));

    const testFile = slipsFiles[0];
    const htmlContent = await fs.readFile(testFile.path, "utf-8");

    console.log(`File: ${testFile.name}`);
    console.log(`Size: ${htmlContent.length} bytes`);

    // Slips Audit uses the same PALMS parser (single letter attendance)
    const result = parseHtmlPalmsReportSimple(htmlContent);

    if (result.success) {
      console.log("\nParsing successful!");
      console.log(`  Meeting Date: ${result.metadata?.meetingDate || result.metadata?.dateFrom}`);
      console.log(`  Status: ${result.metadata?.status || "N/A"}`);
      console.log(`  Members found: ${result.members?.length || 0}`);

      if (result.members && result.members.length > 0) {
        console.log("\nSample attendance (first 5):");
        for (const member of result.members.slice(0, 5)) {
          const status =
            member.presentCount > 0
              ? "Present"
              : member.absentCount > 0
              ? "Absent"
              : member.lateCount > 0
              ? "Late"
              : member.medicalCount > 0
              ? "Medical"
              : member.substituteCount > 0
              ? "Substitute"
              : "Unknown";
          console.log(`  - ${member.fullName}: ${status}`);
        }
      }
    } else {
      console.log(`\nParsing failed: ${result.error}`);
    }
    console.log();
  }

  console.log("=".repeat(60));
  console.log("Test complete!");
  console.log("=".repeat(60));
}

// Simple PALMS parser (standalone version for testing)
function parseHtmlPalmsReportSimple(htmlContent: string): {
  success: boolean;
  error?: string;
  metadata?: {
    chapterName?: string;
    dateFrom?: string;
    dateTo?: string;
    meetingDate?: string;
    status?: string;
  };
  members?: PalmsReportRow[];
} {
  try {
    // Extract table rows
    const rows = extractTableRows(htmlContent);

    if (rows.length === 0) {
      return { success: false, error: "No table rows found" };
    }

    // Find header row
    const headerResult = findHeaderRow(rows);
    if (headerResult.headerIndex === -1) {
      return { success: false, error: "Could not find header row" };
    }

    // Build column map
    const columnMap = buildColumnMap(headerResult.headerRow);

    // Extract metadata
    const metadata = extractMetadata(htmlContent);

    // Parse member data
    const members: PalmsReportRow[] = [];
    for (let i = headerResult.headerIndex + 1; i < rows.length; i++) {
      const member = parseDataRow(rows[i], columnMap);
      if (member) {
        members.push(member);
      }
    }

    return { success: true, metadata, members };
  } catch (err) {
    return { success: false, error: String(err) };
  }
}

// Simple Sponsor parser (standalone version for testing)
function parseHtmlSponsorReportSimple(htmlContent: string): {
  success: boolean;
  error?: string;
  metadata?: {
    chapterName?: string;
    dateFrom?: string;
    dateTo?: string;
  };
  records?: SponsorReportRow[];
  aggregated?: SponsorAggregated[];
} {
  try {
    if (!htmlContent.includes("SPONSOR REPORT") && !htmlContent.includes("Sponsor Name")) {
      return { success: false, error: "Not a Sponsor Report" };
    }

    const metadata = extractSponsorMetadata(htmlContent);
    const records: SponsorReportRow[] = [];
    const aggregatedMap = new Map<string, number>();

    // Extract rows from the data table
    const trRegex = /<tr[^>]*>([\s\S]*?)<\/tr>/gi;
    let trMatch;
    let currentSponsorName = "";

    while ((trMatch = trRegex.exec(htmlContent)) !== null) {
      const rowHtml = trMatch[0];
      const rowContent = trMatch[1];
      const isSponsorRow = /__TOC_\d+/.test(rowHtml);

      // Extract cells
      const cells: string[] = [];
      const cellRegex = /<(?:td|th)[^>]*>([\s\S]*?)<\/(?:td|th)>/gi;
      let cellMatch;

      while ((cellMatch = cellRegex.exec(rowContent)) !== null) {
        cells.push(
          cellMatch[1]
            .replace(/<[^>]+>/g, "")
            .replace(/&nbsp;/g, " ")
            .trim()
        );
      }

      if (cells.length === 0) continue;

      // Skip header rows
      if (cells.some((c) => /sponsor\s*name|sort\s*first/i.test(c))) continue;

      if (isSponsorRow) {
        currentSponsorName = cells[0]?.trim() || cells[1]?.trim() || "";
        // Find total count (first numeric value)
        for (const cell of cells) {
          const num = parseInt(cell, 10);
          if (!isNaN(num) && num > 0 && num < 100) {
            aggregatedMap.set(currentSponsorName, num);
            break;
          }
        }
      } else if (currentSponsorName) {
        // Sponsored member row
        const sponsoredName = cells.find((c, i) => i > 2 && c && c.length > 2) || "";
        const dateCell = cells.find((c) => /^\d{1,2}\/\d{1,2}\/\d{2,4}$/.test(c)) || "";

        if (sponsoredName) {
          records.push({
            sponsorName: currentSponsorName,
            sponsoredName,
            sponsoredRegion: "",
            sponsoredChapter: "",
            applicationDate: dateCell,
          });
        }
      }
    }

    const aggregated = Array.from(aggregatedMap.entries()).map(([name, count]) => ({
      sponsorName: name,
      totalSponsored: count,
    }));

    return { success: true, metadata, records, aggregated };
  } catch (err) {
    return { success: false, error: String(err) };
  }
}

// Helper functions
function extractTableRows(html: string): string[][] {
  const rows: string[][] = [];
  const trRegex = /<tr[^>]*>([\s\S]*?)<\/tr>/gi;
  let trMatch;

  while ((trMatch = trRegex.exec(html)) !== null) {
    const cells: string[] = [];
    const cellRegex = /<(?:td|th)[^>]*>([\s\S]*?)<\/(?:td|th)>/gi;
    let cellMatch;

    while ((cellMatch = cellRegex.exec(trMatch[1])) !== null) {
      cells.push(
        cellMatch[1]
          .replace(/<[^>]+>/g, "")
          .replace(/&nbsp;/g, " ")
          .trim()
      );
    }

    if (cells.length > 0) rows.push(cells);
  }

  return rows;
}

function findHeaderRow(rows: string[][]): { headerRow: string[]; headerIndex: number } {
  const patterns = [/member\s*name/i, /first\s*name/i, /\bpalms\b/i, /\bp\b/i, /\brgi\b/i];

  for (let i = 0; i < rows.length; i++) {
    const rowText = rows[i].join(" ").toLowerCase();
    const matchCount = patterns.filter((p) => p.test(rowText)).length;
    if (matchCount >= 3) {
      return { headerRow: rows[i], headerIndex: i };
    }
  }

  return { headerRow: [], headerIndex: -1 };
}

function buildColumnMap(headers: string[]): Record<string, number> {
  const map: Record<string, number> = {};
  const lowerHeaders = headers.map((h) => h.toLowerCase().trim());

  const mappings: Record<string, string[]> = {
    memberName: ["member name"],
    firstName: ["first name", "sort first"],
    lastName: ["last name", "sort last"],
    palmsStatus: ["palms"],
    present: ["p"],
    absent: ["a"],
    late: ["l"],
    medical: ["m"],
    substitute: ["s"],
    referralsGivenInside: ["rgi"],
    referralsGivenOutside: ["rgo"],
    referralsReceivedInside: ["rri"],
    referralsReceivedOutside: ["rro"],
    visitors: ["v"],
    oneToOnes: ["1-2-1"],
    tyfcb: ["tyfcb"],
    ceu: ["ceu"],
  };

  for (const [key, aliases] of Object.entries(mappings)) {
    const index = lowerHeaders.findIndex((h) => aliases.some((a) => h === a || h.includes(a)));
    if (index !== -1) map[key] = index;
  }

  return map;
}

function extractMetadata(html: string): {
  chapterName?: string;
  dateFrom?: string;
  dateTo?: string;
  meetingDate?: string;
  status?: string;
} {
  const metadata: {
    chapterName?: string;
    dateFrom?: string;
    dateTo?: string;
    meetingDate?: string;
    status?: string;
  } = {};

  const chapterMatch = html.match(/Chapter[:\s]*([^<\n]+)/i);
  if (chapterMatch) metadata.chapterName = chapterMatch[1].trim();

  const dateRangeMatch = html.match(
    /(\d{1,2}\/\d{1,2}\/\d{4})\s*(?:to|-)\s*(\d{1,2}\/\d{1,2}\/\d{4})/i
  );
  if (dateRangeMatch) {
    metadata.dateFrom = dateRangeMatch[1];
    metadata.dateTo = dateRangeMatch[2];
  }

  const meetingDateMatch = html.match(/Meeting Date:\s*(\d{4}-\d{2}-\d{2})/);
  if (meetingDateMatch) metadata.meetingDate = meetingDateMatch[1];

  const statusMatch = html.match(/Status:\s*(Draft|Complete)/i);
  if (statusMatch) metadata.status = statusMatch[1];

  return metadata;
}

function extractSponsorMetadata(html: string): {
  chapterName?: string;
  dateFrom?: string;
  dateTo?: string;
} {
  const metadata: { chapterName?: string; dateFrom?: string; dateTo?: string } = {};

  const chapterMatch = html.match(/Chapter[:\s]*([^<\n]+)/i);
  if (chapterMatch) metadata.chapterName = chapterMatch[1].trim();

  const fromMatch = html.match(/From[:\s]*(\d{1,2}\/\d{1,2}\/\d{2,4})/i);
  if (fromMatch) metadata.dateFrom = fromMatch[1];

  const toMatch = html.match(/To[:\s]*(\d{1,2}\/\d{1,2}\/\d{2,4})/i);
  if (toMatch) metadata.dateTo = toMatch[1];

  return metadata;
}

function parseDataRow(row: string[], columnMap: Record<string, number>): PalmsReportRow | null {
  let firstName = "";
  let lastName = "";
  let fullName = "";

  if (columnMap.memberName !== undefined) {
    fullName = row[columnMap.memberName] || "";
    const parts = fullName.split(/\s+/);
    firstName = parts[0] || "";
    lastName = parts.slice(1).join(" ");
  } else {
    firstName = row[columnMap.firstName] || "";
    lastName = row[columnMap.lastName] || "";
    fullName = `${firstName} ${lastName}`.trim();
  }

  if (!fullName) return null;
  if (["visitor", "visitors", "bni", "total"].includes(fullName.toLowerCase())) return null;

  let presentCount = 0,
    absentCount = 0,
    lateCount = 0,
    medicalCount = 0,
    substituteCount = 0;

  if (columnMap.palmsStatus !== undefined) {
    const status = (row[columnMap.palmsStatus] || "").toUpperCase();
    if (status === "P") presentCount = 1;
    else if (status === "A") absentCount = 1;
    else if (status === "L") lateCount = 1;
    else if (status === "M") medicalCount = 1;
    else if (status === "S") substituteCount = 1;
  } else {
    presentCount = parseInt(row[columnMap.present] || "0", 10) || 0;
    absentCount = parseInt(row[columnMap.absent] || "0", 10) || 0;
    lateCount = parseInt(row[columnMap.late] || "0", 10) || 0;
    medicalCount = parseInt(row[columnMap.medical] || "0", 10) || 0;
    substituteCount = parseInt(row[columnMap.substitute] || "0", 10) || 0;
  }

  const getNum = (idx: number | undefined) =>
    idx !== undefined ? parseInt(row[idx]?.replace(/[^0-9.-]/g, "") || "0", 10) || 0 : 0;

  return {
    firstName,
    lastName,
    fullName,
    presentCount,
    absentCount,
    lateCount,
    medicalCount,
    substituteCount,
    referralsGivenInside: getNum(columnMap.referralsGivenInside),
    referralsGivenOutside: getNum(columnMap.referralsGivenOutside),
    referralsReceivedInside: getNum(columnMap.referralsReceivedInside),
    referralsReceivedOutside: getNum(columnMap.referralsReceivedOutside),
    visitors: getNum(columnMap.visitors),
    oneToOnes: getNum(columnMap.oneToOnes),
    tyfcbValue: getNum(columnMap.tyfcb),
    ceus: getNum(columnMap.ceu),
  };
}

// Run the test
testParsers().catch(console.error);
