/**
 * Direct Import and Scoring Script
 *
 * This script directly imports HTML reports and calculates scores
 * without going through the HTTP API (no auth required).
 *
 * Run with: npx ts-node scripts/import-and-score.ts
 *
 * Arguments:
 *   --chapter=<id>  Chapter ID (optional, uses first chapter if not specified)
 *   --month=<YYYY-MM>  Specific month to import (optional, imports all found)
 *   --dry-run  Preview without importing
 */

import { PrismaClient, ReportType, ImportSource, Prisma } from "@prisma/client";
import * as fs from "fs/promises";
import * as path from "path";

// Import the parsers using relative paths with .js extension for ESM compatibility
import { parseHtmlPalmsReport, parseHtmlSponsorReport } from "../src/lib/import/html-parser.js";
import { MemberMatcher } from "../src/lib/import/member-matcher.js";
import { normalizeName } from "../src/lib/import/fuzzy-match.js";
import {
  recalculateAllScores,
} from "../src/lib/scoring/calculator.js";

const prisma = new PrismaClient();

interface CLIArgs {
  chapterId?: string;
  month?: string;
  dryRun: boolean;
}

function parseArgs(): CLIArgs {
  const args: CLIArgs = { dryRun: false };

  for (const arg of process.argv.slice(2)) {
    if (arg.startsWith("--chapter=")) {
      args.chapterId = arg.split("=")[1];
    } else if (arg.startsWith("--month=")) {
      args.month = arg.split("=")[1];
    } else if (arg === "--dry-run") {
      args.dryRun = true;
    }
  }

  return args;
}

async function getChapter(chapterId?: string) {
  if (chapterId) {
    return prisma.chapter.findUnique({ where: { id: chapterId } });
  }

  // Get first chapter
  return prisma.chapter.findFirst({ where: { status: "ACTIVE" } });
}

async function findReportFiles(workerDir: string) {
  const reportsDir = path.join(workerDir, "reports");
  const palmsFiles: { path: string; month: string }[] = [];
  const sponsorFiles: { path: string; month: string }[] = [];

  try {
    const files = await fs.readdir(reportsDir);

    for (const file of files) {
      const filePath = path.join(reportsDir, file);

      if (file.startsWith("palms-") && file.endsWith(".html")) {
        const match = file.match(/palms-(\d{4}-\d{2})\.html/);
        if (match) {
          palmsFiles.push({ path: filePath, month: match[1] });
        }
      } else if (file.startsWith("sponsor-report-") && file.endsWith(".html")) {
        const match = file.match(/sponsor-report-(\d{4}-\d{2})\.html/);
        if (match) {
          sponsorFiles.push({ path: filePath, month: match[1] });
        }
      }
    }
  } catch {
    // Check root directory too
  }

  // Also check worker root
  try {
    const files = await fs.readdir(workerDir);

    for (const file of files) {
      const filePath = path.join(workerDir, file);

      if (file.startsWith("sponsor-report-") && file.endsWith(".html")) {
        const match = file.match(/sponsor-report-(\d{4}-\d{2})\.html/);
        if (match && !sponsorFiles.find((f) => f.month === match[1])) {
          sponsorFiles.push({ path: filePath, month: match[1] });
        }
      }
    }
  } catch {
    // Ignore
  }

  palmsFiles.sort((a, b) => a.month.localeCompare(b.month));
  sponsorFiles.sort((a, b) => a.month.localeCompare(b.month));

  return { palmsFiles, sponsorFiles };
}

async function importPalmsReport(
  chapterId: string,
  filePath: string,
  reportMonth: string,
  dryRun: boolean
): Promise<{ success: boolean; matched: number; unmatched: number; errors: string[] }> {
  const errors: string[] = [];

  // Read and parse HTML
  const htmlContent = await fs.readFile(filePath, "utf-8");
  const parseResult = parseHtmlPalmsReport(htmlContent);

  if (!parseResult.success || !parseResult.data) {
    return {
      success: false,
      matched: 0,
      unmatched: 0,
      errors: [parseResult.error || "Failed to parse PALMS report"],
    };
  }

  const palmsData = parseResult.data;

  // Get chapter members
  const members = await prisma.member.findMany({
    where: { chapterId, status: "ACTIVE" },
    select: { id: true, firstName: true, lastName: true },
  });

  if (members.length === 0) {
    return {
      success: false,
      matched: 0,
      unmatched: 0,
      errors: ["No active members found in chapter"],
    };
  }

  // Match members
  const matcher = new MemberMatcher(members);
  const palmsMatch = matcher.matchFromPalms(palmsData.members);

  if (dryRun) {
    return {
      success: true,
      matched: palmsMatch.matched.length,
      unmatched: palmsMatch.unmatched.length,
      errors: [],
    };
  }

  // Create import batch
  const importBatch = await prisma.importBatch.create({
    data: {
      chapterId,
      reportType: ReportType.MONTHLY,
      reportMonth,
      fileName: path.basename(filePath),
      rowsTotal: palmsData.members.length,
      rowsSuccessful: palmsMatch.matched.length,
      rowsFailed: palmsMatch.unmatched.length,
      errors:
        palmsMatch.unmatched.length > 0
          ? palmsMatch.unmatched.map((m) => ({
              name: m.inputName,
              suggestions: m.suggestions,
            }))
          : undefined,
      importedBy: "SYSTEM",
    },
  });

  // Import each matched member
  let imported = 0;
  for (const match of palmsMatch.matched) {
    if (!match.memberId) continue;

    const palmsRow = palmsData.members.find(
      (m) => normalizeName(m.fullName) === normalizeName(match.inputName)
    );
    if (!palmsRow) continue;

    const totalMeetings =
      palmsRow.presentCount +
      palmsRow.absentCount +
      palmsRow.lateCount +
      palmsRow.medicalCount +
      palmsRow.substituteCount;

    const attendedMeetings =
      palmsRow.presentCount + palmsRow.lateCount + palmsRow.substituteCount;

    const attendanceRate =
      totalMeetings > 0 ? (attendedMeetings / totalMeetings) * 100 : 0;

    try {
      await prisma.rawActivityData.upsert({
        where: {
          memberId_reportMonth_reportType: {
            memberId: match.memberId,
            reportMonth,
            reportType: ReportType.MONTHLY,
          },
        },
        create: {
          memberId: match.memberId,
          chapterId,
          reportMonth,
          reportType: ReportType.MONTHLY,
          attendanceRate: new Prisma.Decimal(attendanceRate),
          attendanceCount: attendedMeetings,
          totalMeetings,
          referralsGiven:
            palmsRow.referralsGivenInside + palmsRow.referralsGivenOutside,
          referralsReceived:
            palmsRow.referralsReceivedInside + palmsRow.referralsReceivedOutside,
          oneToOnes: palmsRow.oneToOnes,
          weeksInPeriod: 4,
          ceus: new Prisma.Decimal(palmsRow.ceus),
          visitorsInvited: palmsRow.visitors,
          tyfcbValue: new Prisma.Decimal(palmsRow.tyfcbValue),
          sponsorships: 0,
          source: ImportSource.BNI_AUTOMATION,
          importBatchId: importBatch.id,
          importedBy: "SYSTEM",
        },
        update: {
          attendanceRate: new Prisma.Decimal(attendanceRate),
          attendanceCount: attendedMeetings,
          totalMeetings,
          referralsGiven:
            palmsRow.referralsGivenInside + palmsRow.referralsGivenOutside,
          referralsReceived:
            palmsRow.referralsReceivedInside + palmsRow.referralsReceivedOutside,
          oneToOnes: palmsRow.oneToOnes,
          weeksInPeriod: 4,
          ceus: new Prisma.Decimal(palmsRow.ceus),
          visitorsInvited: palmsRow.visitors,
          tyfcbValue: new Prisma.Decimal(palmsRow.tyfcbValue),
          source: ImportSource.BNI_AUTOMATION,
          importBatchId: importBatch.id,
          importedBy: "SYSTEM",
        },
      });
      imported++;
    } catch (err) {
      errors.push(`Failed to import ${match.inputName}: ${err}`);
    }
  }

  return {
    success: true,
    matched: imported,
    unmatched: palmsMatch.unmatched.length,
    errors,
  };
}

async function importSponsorReport(
  chapterId: string,
  filePath: string,
  reportMonth: string,
  dryRun: boolean
): Promise<{ success: boolean; sponsors: number; errors: string[] }> {
  const errors: string[] = [];

  // Read and parse HTML
  const htmlContent = await fs.readFile(filePath, "utf-8");
  const parseResult = parseHtmlSponsorReport(htmlContent);

  if (!parseResult.success || !parseResult.data) {
    return {
      success: false,
      sponsors: 0,
      errors: [parseResult.error || "Failed to parse Sponsor report"],
    };
  }

  const sponsorData = parseResult.data;

  if (dryRun) {
    return {
      success: true,
      sponsors: sponsorData.aggregatedByMember.length,
      errors: [],
    };
  }

  // Get chapter members
  const members = await prisma.member.findMany({
    where: { chapterId, status: "ACTIVE" },
    select: { id: true, firstName: true, lastName: true },
  });

  const matcher = new MemberMatcher(members);

  // Update sponsorship counts in raw activity data
  let updated = 0;
  for (const agg of sponsorData.aggregatedByMember) {
    const match = matcher.matchName(agg.sponsorName);
    if (match.memberId && match.confidence !== "no_match") {
      try {
        // Update the sponsorships count for this member's activity data
        const existingData = await prisma.rawActivityData.findFirst({
          where: {
            memberId: match.memberId,
            reportMonth,
          },
        });

        if (existingData) {
          await prisma.rawActivityData.update({
            where: { id: existingData.id },
            data: { sponsorships: agg.totalSponsored },
          });
          updated++;
        }
      } catch (err) {
        errors.push(`Failed to update sponsor count for ${agg.sponsorName}: ${err}`);
      }
    }
  }

  return {
    success: true,
    sponsors: updated,
    errors,
  };
}

async function main() {
  const args = parseArgs();

  console.log("=".repeat(70));
  console.log("BNI Report Import and Scoring");
  console.log("=".repeat(70));
  console.log();

  if (args.dryRun) {
    console.log("*** DRY RUN MODE - No data will be imported ***");
    console.log();
  }

  // Get chapter
  console.log("Step 1: Getting chapter...");
  const chapter = await getChapter(args.chapterId);
  if (!chapter) {
    console.error("  ✗ No chapter found");
    await prisma.$disconnect();
    process.exit(1);
  }
  console.log(`  ✓ Chapter: ${chapter.name} (${chapter.id})`);

  // Count members
  const memberCount = await prisma.member.count({
    where: { chapterId: chapter.id, status: "ACTIVE" },
  });
  console.log(`  ✓ Active members: ${memberCount}`);
  console.log();

  // Find report files
  console.log("Step 2: Finding report files...");
  const workerDir = path.join(__dirname, "..", "worker");
  const { palmsFiles, sponsorFiles } = await findReportFiles(workerDir);

  console.log(`  PALMS reports: ${palmsFiles.length}`);
  for (const file of palmsFiles) {
    console.log(`    - ${file.month}`);
  }

  console.log(`  Sponsor reports: ${sponsorFiles.length}`);
  for (const file of sponsorFiles) {
    console.log(`    - ${file.month}`);
  }
  console.log();

  // Import PALMS reports
  console.log("Step 3: Importing PALMS reports...");
  console.log("-".repeat(70));

  const importResults: { month: string; matched: number; unmatched: number }[] = [];

  for (const file of palmsFiles) {
    if (args.month && file.month !== args.month) continue;

    console.log(`\n  ${file.month}:`);
    const result = await importPalmsReport(
      chapter.id,
      file.path,
      file.month,
      args.dryRun
    );

    if (result.success) {
      console.log(`    ✓ Matched: ${result.matched}/${result.matched + result.unmatched}`);
      importResults.push({
        month: file.month,
        matched: result.matched,
        unmatched: result.unmatched,
      });
    } else {
      console.log(`    ✗ Failed: ${result.errors.join(", ")}`);
    }
  }
  console.log();

  // Import Sponsor reports
  if (sponsorFiles.length > 0) {
    console.log("Step 4: Importing Sponsor reports...");
    console.log("-".repeat(70));

    for (const file of sponsorFiles) {
      if (args.month && file.month !== args.month) continue;

      console.log(`\n  ${file.month}:`);
      const result = await importSponsorReport(
        chapter.id,
        file.path,
        file.month,
        args.dryRun
      );

      if (result.success) {
        console.log(`    ✓ Updated ${result.sponsors} sponsor records`);
      } else {
        console.log(`    ✗ Failed: ${result.errors.join(", ")}`);
      }
    }
    console.log();
  }

  // Calculate scores
  if (!args.dryRun && importResults.length > 0) {
    console.log("Step 5: Calculating scores...");
    console.log("-".repeat(70));

    try {
      const scoreResult = await recalculateAllScores(chapter.id);
      console.log(`  ✓ Processed ${scoreResult.monthsProcessed} months`);
      console.log(`  ✓ Calculated scores for ${scoreResult.membersProcessed} member-months`);
    } catch (err) {
      console.error("  ✗ Scoring failed:", err);
    }
    console.log();
  }

  // Summary
  console.log("=".repeat(70));
  console.log("Summary");
  console.log("-".repeat(70));

  const totalMatched = importResults.reduce((sum, r) => sum + r.matched, 0);
  const totalUnmatched = importResults.reduce((sum, r) => sum + r.unmatched, 0);

  console.log(`  Months imported: ${importResults.length}`);
  console.log(`  Total matched: ${totalMatched}`);
  console.log(`  Total unmatched: ${totalUnmatched}`);

  if (!args.dryRun) {
    // Show latest scores
    const latestMonth = importResults[importResults.length - 1]?.month;
    if (latestMonth) {
      const scores = await prisma.monthlyScore.findMany({
        where: {
          chapterId: chapter.id,
          month: latestMonth,
        },
        include: {
          member: {
            select: { firstName: true, lastName: true },
          },
        },
        orderBy: { totalScore: "desc" },
        take: 10,
      });

      if (scores.length > 0) {
        console.log();
        console.log(`  Top 10 Scores for ${latestMonth}:`);
        console.log("-".repeat(70));
        for (const score of scores) {
          const color =
            score.colorStatus === "GREEN"
              ? "🟢"
              : score.colorStatus === "AMBER"
              ? "🟡"
              : score.colorStatus === "RED"
              ? "🔴"
              : "⚪";
          console.log(
            `    ${color} ${score.member.firstName} ${score.member.lastName}: ${score.totalScore} pts`
          );
        }
      }
    }
  }

  console.log("=".repeat(70));
  console.log("Done!");

  await prisma.$disconnect();
}

main().catch(async (err) => {
  console.error("Fatal error:", err);
  await prisma.$disconnect();
  process.exit(1);
});
