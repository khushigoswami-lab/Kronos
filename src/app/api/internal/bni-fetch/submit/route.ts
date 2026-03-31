/**
 * Internal BNI Fetch Submit API Endpoint
 * POST /api/internal/bni-fetch/submit - Worker submits scraped report data
 *
 * This endpoint is called by the BNI worker after scraping a report.
 * It processes the HTML content and imports the data into the database.
 */

import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { z } from "zod";
import { BniReportType, ImportSource, Prisma } from "@prisma/client";
import { parseHtmlPalmsReport, parseHtmlSponsorReport } from "@/lib/import/html-parser";
import { MemberMatcher } from "@/lib/import/member-matcher";
import { normalizeName } from "@/lib/import/fuzzy-match";

// Internal API key for worker authentication
const WORKER_API_KEY = process.env.WORKER_API_KEY;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function resolveImportUser(triggeredBy: string | null): string {
  if (triggeredBy && (UUID_RE.test(triggeredBy) || triggeredBy === "BNI_WORKER")) {
    return triggeredBy;
  }
  return "BNI_WORKER";
}

const submitSchema = z.object({
  jobId: z.string().uuid(),
  reportType: z.enum(["PALMS", "SPONSOR", "SLIPS_AUDIT"]),
  htmlContent: z.string().min(100, "HTML content too short"),
  reportMonth: z.string().regex(/^\d{4}-\d{2}$/).optional(),
  workerId: z.string().optional(),
});

export async function POST(request: NextRequest) {
  try {
    // Verify worker API key
    const apiKey = request.headers.get("x-api-key");
    if (!WORKER_API_KEY || apiKey !== WORKER_API_KEY) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    // Parse request body
    const body = await request.json();
    const result = submitSchema.safeParse(body);

    if (!result.success) {
      return NextResponse.json(
        { error: "Invalid input", details: result.error.flatten() },
        { status: 400 }
      );
    }

    const { jobId, reportType, htmlContent, reportMonth, workerId } = result.data;

    // Get the job
    const job = await prisma.bniFetchJob.findUnique({
      where: { id: jobId },
      include: { chapter: true },
    });

    if (!job) {
      return NextResponse.json({ error: "Job not found" }, { status: 404 });
    }

    // Verify job is in correct state (allow COMPLETED for multi-report jobs
    // where a previous report type already submitted successfully)
    if (job.status !== "PROCESSING" && job.status !== "COMPLETED") {
      return NextResponse.json(
        { error: `Job is not in PROCESSING or COMPLETED state (current: ${job.status})` },
        { status: 400 }
      );
    }

    // Process based on report type
    if (reportType === "PALMS") {
      const importResult = await processPalmsHtml(
        job.chapterId,
        htmlContent,
        reportMonth || job.reportMonth || getCurrentMonth(),
        job.triggeredBy
      );

      // Record history
      await prisma.bniFetchHistory.create({
        data: {
          chapterId: job.chapterId,
          jobId: job.id,
          reportType: "PALMS",
          success: importResult.success,
          reportMonth: reportMonth || job.reportMonth || getCurrentMonth(),
          recordsFound: importResult.membersProcessed,
          recordsImported: importResult.membersMatched,
          errorMessage: importResult.errors?.join("; ") || null,
          importBatchId: importResult.importBatchId,
          metadata: {
            workerId,
            unmatchedNames: importResult.unmatchedNames,
          } as Prisma.InputJsonValue,
        },
      });

      // Update job status
      await prisma.bniFetchJob.update({
        where: { id: jobId },
        data: {
          status: importResult.success ? "COMPLETED" : "FAILED",
          completedAt: new Date(),
          lastError: importResult.success ? null : importResult.errors?.join("; "),
          resultData: {
            reportType: "PALMS",
            membersProcessed: importResult.membersProcessed,
            membersMatched: importResult.membersMatched,
            unmatchedNames: importResult.unmatchedNames,
          } as Prisma.InputJsonValue,
        },
      });

      return NextResponse.json({
        success: importResult.success,
        membersProcessed: importResult.membersProcessed,
        membersMatched: importResult.membersMatched,
        unmatchedNames: importResult.unmatchedNames,
        errors: importResult.errors,
      });
    }

    if (reportType === "SPONSOR") {
      const importResult = await processSponsorHtml(
        job.chapterId,
        htmlContent,
        reportMonth || job.reportMonth || getCurrentMonth(),
        job.triggeredBy
      );

      // Record history
      await prisma.bniFetchHistory.create({
        data: {
          chapterId: job.chapterId,
          jobId: job.id,
          reportType: "SPONSOR",
          success: importResult.success,
          reportMonth: reportMonth || job.reportMonth || getCurrentMonth(),
          recordsFound: importResult.sponsorsProcessed,
          recordsImported: importResult.membersUpdated,
          errorMessage: importResult.errors?.join("; ") || null,
          metadata: {
            workerId,
            unmatchedSponsors: importResult.unmatchedSponsors,
          } as Prisma.InputJsonValue,
        },
      });

      // Update job status
      await prisma.bniFetchJob.update({
        where: { id: jobId },
        data: {
          status: importResult.success ? "COMPLETED" : "FAILED",
          completedAt: new Date(),
          lastError: importResult.success ? null : importResult.errors?.join("; "),
          resultData: {
            reportType: "SPONSOR",
            sponsorsProcessed: importResult.sponsorsProcessed,
            membersUpdated: importResult.membersUpdated,
            unmatchedSponsors: importResult.unmatchedSponsors,
          } as Prisma.InputJsonValue,
        },
      });

      return NextResponse.json({
        success: importResult.success,
        sponsorsProcessed: importResult.sponsorsProcessed,
        membersUpdated: importResult.membersUpdated,
        unmatchedSponsors: importResult.unmatchedSponsors,
        errors: importResult.errors,
      });
    }

    // Other report types not yet implemented
    return NextResponse.json(
      { error: `Report type ${reportType} not yet implemented` },
      { status: 501 }
    );
  } catch (error) {
    console.error("Error processing BNI fetch submission:", error);
    return NextResponse.json(
      { error: "Failed to process submission" },
      { status: 500 }
    );
  }
}

interface PalmsImportResult {
  success: boolean;
  membersProcessed: number;
  membersMatched: number;
  unmatchedNames: string[];
  errors?: string[];
  importBatchId?: string;
}

async function processPalmsHtml(
  chapterId: string,
  htmlContent: string,
  reportMonth: string,
  userId: string | null
): Promise<PalmsImportResult> {
  // Parse the HTML content
  const parseResult = parseHtmlPalmsReport(htmlContent);

  if (!parseResult.success || !parseResult.data) {
    return {
      success: false,
      membersProcessed: 0,
      membersMatched: 0,
      unmatchedNames: [],
      errors: [parseResult.error || "Failed to parse HTML content"],
    };
  }

  const palmsData = parseResult.data;

  // Get chapter members for matching
  const members = await prisma.member.findMany({
    where: { chapterId, status: "ACTIVE" },
    select: { id: true, firstName: true, lastName: true },
  });

  const matcher = new MemberMatcher(members);
  const palmsMatch = matcher.matchFromPalms(palmsData.members);

  // Create import batch
  const importBatch = await prisma.importBatch.create({
    data: {
      chapterId,
      reportType: "MONTHLY",
      reportMonth,
      fileName: `PALMS_BNI_${reportMonth}.html`,
      rowsTotal: palmsData.members.length,
      rowsSuccessful: palmsMatch.matched.length,
      rowsFailed: palmsMatch.unmatched.length,
      errors: palmsMatch.unmatched.length > 0
        ? palmsMatch.unmatched.map(m => ({ name: m.inputName, suggestions: m.suggestions }))
        : undefined,
      importedBy: resolveImportUser(userId),
    },
  });

  // Process each matched member
  let fromPalms = 0;

  for (const match of palmsMatch.matched) {
    if (!match.memberId) continue;

    // Find the PALMS row for this member
    const palmsRow = palmsData.members.find(
      (m) => normalizeName(m.fullName) === normalizeName(match.inputName)
    );
    if (!palmsRow) continue;

    // Calculate total meetings
    const totalMeetings =
      palmsRow.presentCount +
      palmsRow.absentCount +
      palmsRow.lateCount +
      palmsRow.medicalCount +
      palmsRow.substituteCount;

    // Calculate attendance rate
    const attendedMeetings =
      palmsRow.presentCount + palmsRow.lateCount + palmsRow.substituteCount;
    const attendanceRate =
      totalMeetings > 0 ? (attendedMeetings / totalMeetings) * 100 : 0;

    // Calculate referrals
    const referralsGiven =
      palmsRow.referralsGivenInside + palmsRow.referralsGivenOutside;

    // Upsert raw activity data
    await prisma.rawActivityData.upsert({
      where: {
        memberId_reportMonth_reportType: {
          memberId: match.memberId,
          reportMonth,
          reportType: "MONTHLY",
        },
      },
      create: {
        memberId: match.memberId,
        chapterId,
        reportMonth,
        reportType: "MONTHLY",
        attendanceRate: new Prisma.Decimal(attendanceRate),
        attendanceCount: attendedMeetings,
        totalMeetings,
        referralsGiven,
        referralsReceived:
          palmsRow.referralsReceivedInside + palmsRow.referralsReceivedOutside,
        oneToOnes: palmsRow.oneToOnes,
        weeksInPeriod: 4, // Default to 4 weeks
        ceus: new Prisma.Decimal(palmsRow.ceus),
        visitorsInvited: palmsRow.visitors,
        tyfcbValue: new Prisma.Decimal(palmsRow.tyfcbValue),
        sponsorships: 0, // No sponsor data from PALMS alone
        source: ImportSource.BNI_AUTOMATION,
        importBatchId: importBatch.id,
        importedBy: resolveImportUser(userId),
        rawRowData: palmsRow.rawRow as Prisma.InputJsonValue,
      },
      update: {
        attendanceRate: new Prisma.Decimal(attendanceRate),
        attendanceCount: attendedMeetings,
        totalMeetings,
        referralsGiven,
        referralsReceived:
          palmsRow.referralsReceivedInside + palmsRow.referralsReceivedOutside,
        oneToOnes: palmsRow.oneToOnes,
        ceus: new Prisma.Decimal(palmsRow.ceus),
        visitorsInvited: palmsRow.visitors,
        tyfcbValue: new Prisma.Decimal(palmsRow.tyfcbValue),
        source: ImportSource.BNI_AUTOMATION,
        importBatchId: importBatch.id,
        importedBy: resolveImportUser(userId),
        rawRowData: palmsRow.rawRow as Prisma.InputJsonValue,
      },
    });

    fromPalms++;
  }

  return {
    success: true,
    membersProcessed: palmsData.members.length,
    membersMatched: palmsMatch.matched.length,
    unmatchedNames: palmsMatch.unmatched.map((m) => m.inputName),
    importBatchId: importBatch.id,
  };
}

interface SponsorImportResult {
  success: boolean;
  sponsorsProcessed: number;
  membersUpdated: number;
  unmatchedSponsors: string[];
  errors?: string[];
}

async function processSponsorHtml(
  chapterId: string,
  htmlContent: string,
  reportMonth: string,
  userId: string | null
): Promise<SponsorImportResult> {
  // Parse the HTML content
  const parseResult = parseHtmlSponsorReport(htmlContent);

  if (!parseResult.success || !parseResult.data) {
    return {
      success: false,
      sponsorsProcessed: 0,
      membersUpdated: 0,
      unmatchedSponsors: [],
      errors: [parseResult.error || "Failed to parse HTML content"],
    };
  }

  const sponsorData = parseResult.data;

  // Get chapter members for matching
  const members = await prisma.member.findMany({
    where: { chapterId, status: "ACTIVE" },
    select: { id: true, firstName: true, lastName: true },
  });

  const matcher = new MemberMatcher(members);

  // Build sponsor lookup map (normalized name -> sponsorship count)
  const sponsorLookup = new Map<string, number>();
  for (const agg of sponsorData.aggregatedByMember) {
    sponsorLookup.set(normalizeName(agg.sponsorName), agg.sponsorshipsInPeriod);
  }

  // Match sponsors to members and update their sponsorship data
  let membersUpdated = 0;
  const unmatchedSponsors: string[] = [];

  for (const [normalizedName, sponsorshipCount] of sponsorLookup.entries()) {
    // Try to match this sponsor name to a member
    const sponsorName = sponsorData.aggregatedByMember.find(
      (a) => normalizeName(a.sponsorName) === normalizedName
    )?.sponsorName || normalizedName;

    const matchResult = matcher.matchName(sponsorName);

    if (!matchResult.memberId) {
      unmatchedSponsors.push(sponsorName);
      continue;
    }

    // Update the RawActivityData for this member
    await prisma.rawActivityData.updateMany({
      where: {
        memberId: matchResult.memberId,
        reportMonth,
        reportType: "MONTHLY",
      },
      data: {
        sponsorships: sponsorshipCount,
      },
    });

    membersUpdated++;
  }

  return {
    success: true,
    sponsorsProcessed: sponsorData.aggregatedByMember.length,
    membersUpdated,
    unmatchedSponsors,
  };
}

function getCurrentMonth(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
}
