import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { userMayAccessChapterRoute } from "@/lib/chapter-api-access";
import { prisma } from "@/lib/prisma";
import { batchActivityDataSchema } from "@/lib/validations/activity-data";
import { calculateChapterScores } from "@/lib/scoring/calculator";
import { getCurrentPeriodMonth } from "@/lib/utils/current-period";

interface RouteParams {
  params: Promise<{ chapterId: string }>;
}

// POST /api/chapters/:chapterId/activity-data/batch - Batch add activity data
export async function POST(request: NextRequest, { params }: RouteParams) {
  try {
    const { chapterId } = await params;
    const session = await auth();

    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    // Chapter admins can only access their own chapter
    if (
      session.user.role === "CHAPTER_ADMIN" &&
      !(await userMayAccessChapterRoute(session.user, chapterId))
    ) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const body = await request.json();
    const input = batchActivityDataSchema.parse(body);

    // Get all member IDs for this chapter to validate
    const chapterMembers = await prisma.member.findMany({
      where: { chapterId },
      select: { id: true },
    });
    const validMemberIds = new Set(chapterMembers.map((m) => m.id));

    // Process results
    const results = {
      success: 0,
      failed: 0,
      errors: [] as { memberId: string; error: string }[],
    };

    // Process in a transaction
    await prisma.$transaction(async (tx) => {
      for (const item of input.data) {
        // Validate member belongs to chapter
        if (!validMemberIds.has(item.memberId)) {
          results.failed++;
          results.errors.push({
            memberId: item.memberId,
            error: "Member not found in this chapter",
          });
          continue;
        }

        try {
          await tx.rawActivityData.upsert({
            where: {
              memberId_reportMonth_reportType: {
                memberId: item.memberId,
                reportMonth: input.reportMonth,
                reportType: input.reportType,
              },
            },
            update: {
              attendanceRate: item.attendanceRate,
              attendanceCount: item.attendanceCount,
              totalMeetings: item.totalMeetings,
              referralsGiven: item.referralsGiven,
              referralsReceived: item.referralsReceived,
              oneToOnes: item.oneToOnes,
              weeksInPeriod: item.weeksInPeriod,
              ceus: item.ceus,
              visitorsInvited: item.visitorsInvited,
              tyfcbValue: item.tyfcbValue,
              tyfcbCurrency: item.tyfcbCurrency,
              sponsorships: item.sponsorships,
              source: "CSV_UPLOAD",
              importedAt: new Date(),
              importedBy: session.user.id,
            },
            create: {
              memberId: item.memberId,
              chapterId,
              reportMonth: input.reportMonth,
              reportType: input.reportType,
              attendanceRate: item.attendanceRate,
              attendanceCount: item.attendanceCount,
              totalMeetings: item.totalMeetings,
              referralsGiven: item.referralsGiven,
              referralsReceived: item.referralsReceived,
              oneToOnes: item.oneToOnes,
              weeksInPeriod: item.weeksInPeriod,
              ceus: item.ceus,
              visitorsInvited: item.visitorsInvited,
              tyfcbValue: item.tyfcbValue,
              tyfcbCurrency: item.tyfcbCurrency,
              sponsorships: item.sponsorships,
              source: "CSV_UPLOAD",
              importedBy: session.user.id,
            },
          });
          results.success++;
        } catch (error) {
          results.failed++;
          results.errors.push({
            memberId: item.memberId,
            error: error instanceof Error ? error.message : "Unknown error",
          });
        }
      }
    });

    // Auto-recalculate scores for the chapter and month
    let scoreResults = null;
    let currentMonthScoreResults = null;
    try {
      scoreResults = await calculateChapterScores(chapterId, input.reportMonth);

      // R15 MR-D — also recompute the in-progress current period score whenever
      // the import is for a *different* month, because new past-month data
      // shifts the rolling 6-month window the in-progress score depends on.
      // Idempotent: calculateChapterScores upserts.
      const chapter = await prisma.chapter.findUnique({
        where: { id: chapterId },
        select: { meetingDay: true, timezone: true, slipCutoffTimeOfDay: true },
      });
      if (chapter) {
        const currentMonth = getCurrentPeriodMonth(
          new Date(),
          chapter.meetingDay,
          chapter.timezone,
          chapter.slipCutoffTimeOfDay,
        );
        if (currentMonth !== input.reportMonth) {
          try {
            currentMonthScoreResults = await calculateChapterScores(chapterId, currentMonth);
          } catch (currErr) {
            console.error("Error recalculating in-progress current-month scores:", currErr);
          }
        }
      }
    } catch (scoreError) {
      console.error("Error calculating chapter scores:", scoreError);
      // Continue - data was saved, score calculation failed
    }

    return NextResponse.json({
      data: {
        reportMonth: input.reportMonth,
        reportType: input.reportType,
        totalRecords: input.data.length,
        success: results.success,
        failed: results.failed,
        errors: results.errors.length > 0 ? results.errors : undefined,
        scoreCalculation: scoreResults,
        currentMonthScoreCalculation: currentMonthScoreResults,
      },
    }, { status: 201 });
  } catch (error) {
    if (error instanceof Error && error.name === "ZodError") {
      return NextResponse.json(
        { error: "Validation error", details: error },
        { status: 400 }
      );
    }

    console.error("Error processing batch activity data:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
