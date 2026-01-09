/**
 * Seed Database from Downloaded Reports
 *
 * This script:
 * 1. Creates a chapter (Kronos based on the reports)
 * 2. Extracts ALL members from ALL PALMS reports (6 months)
 * 3. Uses the latest Slips Audit to determine who is currently ACTIVE
 * 4. Creates a super admin user
 * 5. Imports all PALMS data
 * 6. Calculates scores
 *
 * Run with: npx tsx scripts/seed-from-reports.ts
 */

import { PrismaClient, MemberStatus, UserRole, ChapterStatus, MeetingDay, ReportType, ImportSource, Prisma } from "@prisma/client";
import * as fs from "fs/promises";
import * as path from "path";
import * as bcrypt from "bcrypt";

// Import the parsers
import { parseHtmlPalmsReport, parseHtmlSponsorReport } from "../src/lib/import/html-parser.js";
import { MemberMatcher } from "../src/lib/import/member-matcher.js";
import { normalizeName } from "../src/lib/import/fuzzy-match.js";
import { recalculateAllScores } from "../src/lib/scoring/calculator.js";

const prisma = new PrismaClient();

interface MemberInfo {
  firstName: string;
  lastName: string;
  normalizedKey: string;
}

async function findReportFiles(workerDir: string) {
  const reportsDir = path.join(workerDir, "reports");
  const palmsFiles: { path: string; month: string }[] = [];
  const sponsorFiles: { path: string; month: string }[] = [];
  const slipsAuditFiles: { path: string; date: string }[] = [];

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
      } else if (file.startsWith("slips-audit-") && file.endsWith(".html")) {
        const match = file.match(/slips-audit-(\d{4}-\d{2}-\d{2})\.html/);
        if (match) {
          slipsAuditFiles.push({ path: filePath, date: match[1] });
        }
      }
    }
  } catch {
    // Directory might not exist
  }

  // Also check worker root for reports
  try {
    const files = await fs.readdir(workerDir);
    for (const file of files) {
      if (file.startsWith("sponsor-report-") && file.endsWith(".html")) {
        const match = file.match(/sponsor-report-(\d{4}-\d{2})\.html/);
        if (match && !sponsorFiles.find((f) => f.month === match[1])) {
          sponsorFiles.push({ path: path.join(workerDir, file), month: match[1] });
        }
      }
      if (file.startsWith("slips-audit-") && file.endsWith(".html")) {
        const match = file.match(/slips-audit-(\d{4}-\d{2}-\d{2})\.html/);
        if (match && !slipsAuditFiles.find((f) => f.date === match[1])) {
          slipsAuditFiles.push({ path: path.join(workerDir, file), date: match[1] });
        }
      }
    }
  } catch {
    // Ignore
  }

  palmsFiles.sort((a, b) => a.month.localeCompare(b.month));
  sponsorFiles.sort((a, b) => a.month.localeCompare(b.month));
  slipsAuditFiles.sort((a, b) => a.date.localeCompare(b.date));

  return { palmsFiles, sponsorFiles, slipsAuditFiles };
}

/**
 * Parse the Slips Audit HTML to extract member names
 * This is a simple parser since the format is different from PALMS
 */
function parseSlipsAuditMembers(htmlContent: string): Set<string> {
  const activeMembers = new Set<string>();

  // Extract rows from the tbody
  const tbodyMatch = htmlContent.match(/<tbody>([\s\S]*?)<\/tbody>/i);
  if (!tbodyMatch) return activeMembers;

  const tbody = tbodyMatch[1];

  // Match each row - pattern: <tr class="..."><td>FirstName</td><td class="...">LastName</td>...
  const rowRegex = /<tr[^>]*><td>([^<]*)<\/td><td[^>]*>([^<]*)<\/td>/gi;
  let match;

  while ((match = rowRegex.exec(tbody)) !== null) {
    const firstName = match[1].trim();
    const lastName = match[2].replace(/&nbsp;/g, "").trim();

    // Skip placeholder entries
    if (firstName === "Visitor" || firstName === "BNI" || !firstName || !lastName) {
      continue;
    }

    // Create normalized key for matching
    const normalizedKey = normalizeName(`${firstName} ${lastName}`);
    activeMembers.add(normalizedKey);
  }

  return activeMembers;
}

async function main() {
  console.log("=".repeat(70));
  console.log("Seed Database from Downloaded Reports");
  console.log("=".repeat(70));
  console.log();

  const workerDir = path.join(__dirname, "..", "worker");
  const { palmsFiles, sponsorFiles, slipsAuditFiles } = await findReportFiles(workerDir);

  if (palmsFiles.length === 0) {
    console.error("No PALMS reports found. Please download reports first:");
    console.error("  cd worker && npx ts-node src/batch-download.ts");
    await prisma.$disconnect();
    process.exit(1);
  }

  console.log(`Found ${palmsFiles.length} PALMS reports`);
  console.log(`Found ${sponsorFiles.length} Sponsor reports`);
  console.log(`Found ${slipsAuditFiles.length} Slips Audit reports`);
  console.log();

  // Step 1: Parse ALL PALMS reports to collect all unique members
  console.log("Step 1: Extracting members from ALL PALMS reports...");

  const allMembersMap = new Map<string, MemberInfo>();

  for (const file of palmsFiles) {
    const htmlContent = await fs.readFile(file.path, "utf-8");
    const parseResult = parseHtmlPalmsReport(htmlContent);

    if (!parseResult.success || !parseResult.data) {
      console.log(`  ⚠ Skipping ${file.month}: ${parseResult.error}`);
      continue;
    }

    for (const member of parseResult.data.members) {
      const normalizedKey = normalizeName(`${member.firstName} ${member.lastName}`);
      if (!allMembersMap.has(normalizedKey)) {
        allMembersMap.set(normalizedKey, {
          firstName: member.firstName,
          lastName: member.lastName,
          normalizedKey,
        });
      }
    }
    console.log(`  ✓ ${file.month}: Found ${parseResult.data.members.length} members`);
  }

  console.log(`  Total unique members across all reports: ${allMembersMap.size}`);
  console.log();

  // Step 2: Parse latest Slips Audit to determine active members
  console.log("Step 2: Determining active members from Slips Audit...");

  let activeMemberKeys = new Set<string>();

  if (slipsAuditFiles.length > 0) {
    const latestSlipsAudit = slipsAuditFiles[slipsAuditFiles.length - 1];
    console.log(`  Using latest: ${latestSlipsAudit.date}`);

    const slipsContent = await fs.readFile(latestSlipsAudit.path, "utf-8");
    activeMemberKeys = parseSlipsAuditMembers(slipsContent);

    console.log(`  ✓ Found ${activeMemberKeys.size} active members in Slips Audit`);
  } else {
    console.log("  ⚠ No Slips Audit found - all members will be marked ACTIVE");
    // If no slips audit, mark all as active
    for (const key of allMembersMap.keys()) {
      activeMemberKeys.add(key);
    }
  }
  console.log();

  // Step 3: Create/update chapter
  console.log("Step 3: Creating chapter...");

  // Check if chapter already exists
  let chapter = await prisma.chapter.findFirst({ where: { slug: "kronos" } });

  if (!chapter) {
    chapter = await prisma.chapter.create({
      data: {
        name: "Kronos",
        slug: "kronos",
        status: ChapterStatus.ACTIVE,
        membershipFee: 50000, // ₹50,000 membership fee
        currency: "INR",
        timezone: "Asia/Kolkata",
        meetingDay: MeetingDay.WEDNESDAY,
        settings: {},
      },
    });
    console.log(`  ✓ Created chapter: ${chapter.name}`);
  } else {
    console.log(`  ✓ Using existing chapter: ${chapter.name}`);

    // Clear existing data for fresh import
    console.log("  Clearing existing data...");
    await prisma.monthlyScore.deleteMany({ where: { chapterId: chapter.id } });
    await prisma.rawActivityData.deleteMany({ where: { chapterId: chapter.id } });
    await prisma.importBatch.deleteMany({ where: { chapterId: chapter.id } });
    await prisma.member.deleteMany({ where: { chapterId: chapter.id } });
    console.log("  ✓ Cleared existing member data");
  }
  console.log();

  // Step 4: Create super admin user
  console.log("Step 4: Creating admin user...");

  let adminUser = await prisma.user.findFirst({ where: { role: UserRole.SUPER_ADMIN } });

  if (!adminUser) {
    const passwordHash = await bcrypt.hash("admin123", 10);
    adminUser = await prisma.user.create({
      data: {
        email: "admin@kronos.bni",
        passwordHash,
        firstName: "Admin",
        lastName: "User",
        role: UserRole.SUPER_ADMIN,
        status: "ACTIVE",
      },
    });
    console.log(`  ✓ Created admin user: ${adminUser.email}`);
    console.log(`    Password: admin123`);
  } else {
    console.log(`  ✓ Using existing admin user: ${adminUser.email}`);
  }
  console.log();

  // Step 5: Create members with appropriate status
  console.log("Step 5: Creating members...");

  let activeCount = 0;
  let inactiveCount = 0;

  for (const member of allMembersMap.values()) {
    const isActive = activeMemberKeys.has(member.normalizedKey);

    // Generate email from name
    const email = `${member.firstName.toLowerCase()}.${member.lastName.toLowerCase()}@kronos.bni`
      .replace(/\s+/g, "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "");

    await prisma.member.create({
      data: {
        chapterId: chapter.id,
        firstName: member.firstName,
        lastName: member.lastName,
        email,
        company: "TBD",
        category: "TBD",
        joinDate: new Date("2024-01-01"),
        status: isActive ? MemberStatus.ACTIVE : MemberStatus.INACTIVE,
      },
    });

    if (isActive) {
      activeCount++;
    } else {
      inactiveCount++;
    }
  }

  console.log(`  ✓ Created ${activeCount} ACTIVE members`);
  console.log(`  ✓ Created ${inactiveCount} INACTIVE members (dropped)`);
  console.log(`  ✓ Total: ${allMembersMap.size} members`);
  console.log();

  // Step 6: Import PALMS data (for ALL members, not just active)
  console.log("Step 6: Importing PALMS data...");
  console.log("-".repeat(70));

  // Get all members for matching (both active and inactive)
  const dbMembers = await prisma.member.findMany({
    where: { chapterId: chapter.id },
    select: { id: true, firstName: true, lastName: true, status: true },
  });

  const matcher = new MemberMatcher(dbMembers);

  for (const file of palmsFiles) {
    console.log(`\n  ${file.month}:`);

    const content = await fs.readFile(file.path, "utf-8");
    const result = parseHtmlPalmsReport(content);

    if (!result.success || !result.data) {
      console.log(`    ✗ Failed to parse: ${result.error}`);
      continue;
    }

    const palmsData = result.data;
    const palmsMatch = matcher.matchFromPalms(palmsData.members);

    // Create import batch
    const importBatch = await prisma.importBatch.create({
      data: {
        chapterId: chapter.id,
        reportType: ReportType.MONTHLY,
        reportMonth: file.month,
        fileName: path.basename(file.path),
        rowsTotal: palmsData.members.length,
        rowsSuccessful: palmsMatch.matched.length,
        rowsFailed: palmsMatch.unmatched.length,
        importedBy: adminUser.id,
      },
    });

    // Import data for matched members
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

      await prisma.rawActivityData.upsert({
        where: {
          memberId_reportMonth_reportType: {
            memberId: match.memberId,
            reportMonth: file.month,
            reportType: ReportType.MONTHLY,
          },
        },
        create: {
          memberId: match.memberId,
          chapterId: chapter.id,
          reportMonth: file.month,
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
          importedBy: adminUser.id,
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
          ceus: new Prisma.Decimal(palmsRow.ceus),
          visitorsInvited: palmsRow.visitors,
          tyfcbValue: new Prisma.Decimal(palmsRow.tyfcbValue),
          source: ImportSource.BNI_AUTOMATION,
          importBatchId: importBatch.id,
          importedBy: adminUser.id,
        },
      });
      imported++;
    }

    console.log(`    ✓ Imported ${imported}/${palmsMatch.matched.length + palmsMatch.unmatched.length} members`);
  }
  console.log();

  // Step 7: Import Sponsor data
  if (sponsorFiles.length > 0) {
    console.log("Step 7: Importing Sponsor data...");
    console.log("-".repeat(70));

    for (const file of sponsorFiles) {
      console.log(`\n  ${file.month}:`);

      const content = await fs.readFile(file.path, "utf-8");
      const result = parseHtmlSponsorReport(content);

      if (!result.success || !result.data) {
        console.log(`    ✗ Failed to parse: ${result.error}`);
        continue;
      }

      let updated = 0;
      for (const agg of result.data.aggregatedByMember) {
        const match = matcher.matchName(agg.sponsorName);
        if (match.memberId && match.confidence !== "no_match") {
          // Update sponsorships for all months that fall within the sponsor report period
          const existingData = await prisma.rawActivityData.findFirst({
            where: {
              memberId: match.memberId,
              reportMonth: file.month,
            },
          });

          if (existingData) {
            await prisma.rawActivityData.update({
              where: { id: existingData.id },
              data: { sponsorships: agg.totalSponsored },
            });
            updated++;
          }
        }
      }

      console.log(`    ✓ Updated ${updated} sponsor records`);
    }
    console.log();
  }

  // Step 8: Calculate scores
  console.log("Step 8: Calculating scores...");
  console.log("-".repeat(70));

  try {
    const scoreResult = await recalculateAllScores(chapter.id);
    console.log(`  ✓ Processed ${scoreResult.monthsProcessed} months`);
    console.log(`  ✓ Calculated scores for ${scoreResult.membersProcessed} member-months`);
  } catch (err) {
    console.error("  ✗ Scoring failed:", err);
  }
  console.log();

  // Step 9: Show summary
  console.log("=".repeat(70));
  console.log("Summary");
  console.log("-".repeat(70));

  const totalMembers = await prisma.member.count({ where: { chapterId: chapter.id } });
  const activeMembers = await prisma.member.count({ where: { chapterId: chapter.id, status: MemberStatus.ACTIVE } });
  const inactiveMembers = await prisma.member.count({ where: { chapterId: chapter.id, status: MemberStatus.INACTIVE } });
  const totalActivity = await prisma.rawActivityData.count({ where: { chapterId: chapter.id } });
  const totalScores = await prisma.monthlyScore.count({ where: { chapterId: chapter.id } });

  console.log(`  Chapter: ${chapter.name}`);
  console.log(`  Total Members: ${totalMembers}`);
  console.log(`    - Active: ${activeMembers}`);
  console.log(`    - Inactive (dropped): ${inactiveMembers}`);
  console.log(`  Activity Records: ${totalActivity}`);
  console.log(`  Score Records: ${totalScores}`);
  console.log();

  // Show latest scores for ACTIVE members only
  const latestMonth = palmsFiles[palmsFiles.length - 1]?.month;
  if (latestMonth) {
    const scores = await prisma.monthlyScore.findMany({
      where: {
        chapterId: chapter.id,
        month: latestMonth,
        member: { status: MemberStatus.ACTIVE },
      },
      include: {
        member: {
          select: { firstName: true, lastName: true, status: true },
        },
      },
      orderBy: { totalScore: "desc" },
      take: 10,
    });

    if (scores.length > 0) {
      console.log(`  Top 10 ACTIVE Member Scores for ${latestMonth}:`);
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

  console.log();
  console.log("=".repeat(70));
  console.log("Done! You can now:");
  console.log("  1. Start the app: npm run dev");
  console.log("  2. Login at: http://localhost:3000/login");
  console.log(`     Email: ${adminUser.email}`);
  console.log("     Password: admin123");
  console.log("=".repeat(70));

  await prisma.$disconnect();
}

main().catch(async (err) => {
  console.error("Fatal error:", err);
  await prisma.$disconnect();
  process.exit(1);
});
