import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { userMayAccessChapterRoute } from "@/lib/chapter-api-access";
import { prisma } from "@/lib/prisma";
import {
  createActivityDataSchema,
  activityDataQuerySchema,
} from "@/lib/validations/activity-data";
import { calculateMemberScore, storeMonthlyScore, storeNoDataScore } from "@/lib/scoring/calculator";

interface RouteParams {
  params: Promise<{ chapterId: string }>;
}

// GET /api/chapters/:chapterId/activity-data - Get activity data
export async function GET(request: NextRequest, { params }: RouteParams) {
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

    const { searchParams } = new URL(request.url);
    const query = activityDataQuerySchema.parse({
      memberId: searchParams.get("memberId") || undefined,
      startMonth: searchParams.get("startMonth") || undefined,
      endMonth: searchParams.get("endMonth") || undefined,
      page: searchParams.get("page") || 1,
      limit: searchParams.get("limit") || 20,
    });

    // Build where clause
    const where: Record<string, unknown> = { chapterId };

    if (query.memberId) {
      where.memberId = query.memberId;
    }

    if (query.startMonth || query.endMonth) {
      where.reportMonth = {};
      if (query.startMonth) {
        (where.reportMonth as Record<string, string>).gte = query.startMonth;
      }
      if (query.endMonth) {
        (where.reportMonth as Record<string, string>).lte = query.endMonth;
      }
    }

    const [data, total] = await Promise.all([
      prisma.rawActivityData.findMany({
        where,
        include: {
          member: {
            select: {
              id: true,
              firstName: true,
              lastName: true,
              email: true,
            },
          },
        },
        orderBy: [{ reportMonth: "desc" }, { member: { lastName: "asc" } }],
        skip: (query.page - 1) * query.limit,
        take: query.limit,
      }),
      prisma.rawActivityData.count({ where }),
    ]);

    return NextResponse.json({
      data: data.map((d) => ({
        id: d.id,
        memberId: d.memberId,
        member: d.member,
        reportMonth: d.reportMonth,
        reportType: d.reportType,
        attendanceRate: Number(d.attendanceRate),
        attendanceCount: d.attendanceCount,
        totalMeetings: d.totalMeetings,
        referralsGiven: d.referralsGiven,
        referralsReceived: d.referralsReceived,
        oneToOnes: d.oneToOnes,
        weeksInPeriod: d.weeksInPeriod,
        ceus: Number(d.ceus),
        visitorsInvited: d.visitorsInvited,
        tyfcbValue: Number(d.tyfcbValue),
        tyfcbCurrency: d.tyfcbCurrency,
        sponsorships: d.sponsorships,
        source: d.source,
        importedAt: d.importedAt,
      })),
      pagination: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.ceil(total / query.limit),
      },
    });
  } catch (error) {
    console.error("Error fetching activity data:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}

// POST /api/chapters/:chapterId/activity-data - Add/update single activity data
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
    const data = createActivityDataSchema.parse(body);

    // Verify member belongs to this chapter
    const member = await prisma.member.findFirst({
      where: {
        id: data.memberId,
        chapterId,
      },
    });

    if (!member) {
      return NextResponse.json(
        { error: "Member not found in this chapter" },
        { status: 404 }
      );
    }

    // Upsert activity data
    const activityData = await prisma.rawActivityData.upsert({
      where: {
        memberId_reportMonth_reportType: {
          memberId: data.memberId,
          reportMonth: data.reportMonth,
          reportType: data.reportType,
        },
      },
      update: {
        attendanceRate: data.attendanceRate,
        attendanceCount: data.attendanceCount,
        totalMeetings: data.totalMeetings,
        referralsGiven: data.referralsGiven,
        referralsReceived: data.referralsReceived,
        oneToOnes: data.oneToOnes,
        weeksInPeriod: data.weeksInPeriod,
        ceus: data.ceus,
        visitorsInvited: data.visitorsInvited,
        tyfcbValue: data.tyfcbValue,
        tyfcbCurrency: data.tyfcbCurrency,
        sponsorships: data.sponsorships,
        source: "MANUAL",
        importedAt: new Date(),
        importedBy: session.user.id,
      },
      create: {
        memberId: data.memberId,
        chapterId,
        reportMonth: data.reportMonth,
        reportType: data.reportType,
        attendanceRate: data.attendanceRate,
        attendanceCount: data.attendanceCount,
        totalMeetings: data.totalMeetings,
        referralsGiven: data.referralsGiven,
        referralsReceived: data.referralsReceived,
        oneToOnes: data.oneToOnes,
        weeksInPeriod: data.weeksInPeriod,
        ceus: data.ceus,
        visitorsInvited: data.visitorsInvited,
        tyfcbValue: data.tyfcbValue,
        tyfcbCurrency: data.tyfcbCurrency,
        sponsorships: data.sponsorships,
        source: "MANUAL",
        importedBy: session.user.id,
      },
    });

    // Auto-recalculate score for this member
    try {
      const scoreResult = await calculateMemberScore(
        data.memberId,
        data.reportMonth,
        chapterId
      );

      if (scoreResult) {
        await storeMonthlyScore(
          data.memberId,
          chapterId,
          data.reportMonth,
          scoreResult
        );
      } else {
        await storeNoDataScore(data.memberId, chapterId, data.reportMonth);
      }
    } catch (scoreError) {
      console.error("Error calculating score:", scoreError);
      // Continue - data was saved, score calculation failed
    }

    // Fetch the saved data with calculated score
    const savedData = await prisma.rawActivityData.findUnique({
      where: { id: activityData.id },
      include: {
        member: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
          },
        },
      },
    });

    const monthlyScore = await prisma.monthlyScore.findUnique({
      where: {
        memberId_month: {
          memberId: data.memberId,
          month: data.reportMonth,
        },
      },
    });

    return NextResponse.json({
      data: {
        activityData: savedData,
        score: monthlyScore
          ? {
              totalScore: monthlyScore.totalScore,
              colorStatus: monthlyScore.colorStatus,
              attendanceScore: monthlyScore.attendanceScore,
              oneToOneScore: monthlyScore.oneToOneScore,
              ceuScore: monthlyScore.ceuScore,
              referralScore: monthlyScore.referralScore,
              tyfcbScore: monthlyScore.tyfcbScore,
              visitorScore: monthlyScore.visitorScore,
              sponsorScore: monthlyScore.sponsorScore,
            }
          : null,
      },
    }, { status: 201 });
  } catch (error) {
    if (error instanceof Error && error.name === "ZodError") {
      return NextResponse.json(
        { error: "Validation error", details: error },
        { status: 400 }
      );
    }

    console.error("Error saving activity data:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
