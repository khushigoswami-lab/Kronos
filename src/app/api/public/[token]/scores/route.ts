import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { resolveChapterByToken } from "@/lib/public-token";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { getScoringRules } from "@/lib/scoring/calculator";
import { findMatchingThreshold } from "@/lib/scoring/thresholds";
import { TRAFFIC_LIGHT_COLORS } from "@/lib/constants/colors";
import { getCurrentPeriodMonth } from "@/lib/utils/current-period";
import { ensureProjectedScores } from "@/lib/scoring/projected-calculator";
import {
  buildRollingTrafficPeriodEntries,
  resolveRollingTrafficPeriod,
} from "@/lib/utils/period-utils";

interface RouteParams {
  params: Promise<{ token: string }>;
}

const querySchema = z.object({
  startMonth: z.string().optional(),
  endMonth: z.string().optional(),
  period: z.string().optional(),
  sortBy: z.enum([
    "rank",
    "memberName",
    "totalScore",
    "attendance",
    "oneToOne",
    "ceu",
    "referral",
    "tyfcb",
    "visitor",
    "sponsor",
  ]).default("totalScore"),
  sortOrder: z.enum(["asc", "desc"]).default("desc"),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(25),
});

interface MetricData {
  rawValue: number;
  score: number;
  maxScore: number;
  color: string;
}

interface TrafficLightMember {
  rank: number;
  memberId: string;
  memberName: string;
  company: string;
  totalScore: number;
  colorStatus: string;
  metrics: {
    attendance: MetricData & { rate: number };
    oneToOne: MetricData & { perWeek: number };
    ceu: MetricData & { perWeek: number };
    referral: MetricData & { perWeek: number };
    tyfcb: MetricData & { ratio: number; tyfcbValue?: number; membershipFee?: number; currency?: string };
    visitor: MetricData & { count: number };
    sponsor: MetricData & { count: number };
  };
}

import { requirePublicPin } from "@/lib/public-pin";

// GET /api/public/:token/scores
export async function GET(request: NextRequest, { params }: RouteParams) {
  try {
    const { token } = await params;

    const chapter = await resolveChapterByToken(token);
    if (!chapter) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }

    const pinCheck = await requirePublicPin(request, chapter);
    if (pinCheck) return pinCheck;

    const chapterId = chapter.id;

    // Parse query parameters
    const { searchParams } = new URL(request.url);
    const rawQuery = {
      startMonth: searchParams.get("startMonth") || undefined,
      endMonth: searchParams.get("endMonth") || undefined,
      period: searchParams.get("period") ?? undefined,
      sortBy: searchParams.get("sortBy") || "totalScore",
      sortOrder: searchParams.get("sortOrder") || "desc",
      page: searchParams.get("page") || 1,
      limit: searchParams.get("limit") || 25,
    };

    const query = querySchema.parse(rawQuery);

    const currentEndMonth = getCurrentPeriodMonth(
      new Date(),
      chapter.meetingDay,
      chapter.timezone,
      chapter.slipCutoffTimeOfDay,
    );
    const hasRange = searchParams.has("startMonth") || searchParams.has("endMonth");
    const entries = buildRollingTrafficPeriodEntries(currentEndMonth);
    const requestedRange = hasRange && query.startMonth && query.endMonth
      ? entries.find(
          (entry) =>
            entry.startMonth === query.startMonth && entry.endMonth === query.endMonth,
        )
      : undefined;
    const resolvedPeriod = requestedRange
      ? {
          startMonth: requestedRange.startMonth,
          endMonth: requestedRange.endMonth,
          kind: requestedRange.kind,
          wasReset: false,
        }
      : hasRange
        ? resolveRollingTrafficPeriod("invalid-range", currentEndMonth)
        : resolveRollingTrafficPeriod(query.period, currentEndMonth);
    const { startMonth, endMonth } = resolvedPeriod;

    if (endMonth > currentEndMonth) {
      await ensureProjectedScores(chapterId, currentEndMonth);
    }

    // Get scoring rules for color lookups
    const rules = await getScoringRules(chapterId);

    // Calculate months in the range
    const monthsCount = getMonthsBetween(startMonth, endMonth);

    const latestMonthInRange = endMonth;

    // Build order by clause based on sortBy
    const orderByField = getSortField(query.sortBy);
    const orderByClause: Prisma.MonthlyScoreOrderByWithRelationInput[] = [
      { [orderByField]: query.sortOrder },
    ];

    if (orderByField !== "totalScore") {
      orderByClause.push({ totalScore: "desc" });
    }

    // Append stable unique tiebreaker for deterministic pagination
    orderByClause.push({ memberId: "asc" });

    // Get scores for the end month (latest in range) with member info
    const [scores, totalCount, summary, chapterData] = await Promise.all([
      prisma.monthlyScore.findMany({
        where: {
          chapterId,
          month: latestMonthInRange,
          member: {
            status: "ACTIVE",
          },
        },
        include: {
          member: {
            select: {
              id: true,
              firstName: true,
              lastName: true,
              company: true,
            },
          },
        },
        orderBy: orderByClause,
        skip: (query.page - 1) * query.limit,
        take: query.limit,
      }),
      prisma.monthlyScore.count({
        where: {
          chapterId,
          month: latestMonthInRange,
          member: {
            status: "ACTIVE",
          },
        },
      }),
      // Get summary counts
      prisma.monthlyScore.groupBy({
        by: ["colorStatus"],
        where: {
          chapterId,
          month: latestMonthInRange,
          member: {
            status: "ACTIVE",
          },
        },
        _count: true,
      }),
      // Get chapter data for TYFCB enrichment
      prisma.chapter.findUnique({
        where: { id: chapterId },
        select: {
          membershipFee: true,
          currency: true,
        },
      }),
    ]);

    // Fetch TYFCB values for all members in this page
    const memberIds = scores.map(s => s.memberId);
    const rawActivityData = await prisma.rawActivityData.findMany({
      where: {
        chapterId,
        memberId: { in: memberIds },
        reportMonth: latestMonthInRange,
        reportType: "MONTHLY",
      },
      select: {
        memberId: true,
        tyfcbValue: true,
      },
    });

    // Create a lookup map for TYFCB values
    const tyfcbValueMap = new Map(
      rawActivityData.map(r => [r.memberId, r.tyfcbValue])
    );

    // Calculate average score
    const avgResult = await prisma.monthlyScore.aggregate({
      where: {
        chapterId,
        month: latestMonthInRange,
        member: {
          status: "ACTIVE",
        },
      },
      _avg: {
        totalScore: true,
      },
    });

    // Build summary object
    const summaryMap = new Map(summary.map(s => [s.colorStatus, s._count]));
    const summaryData = {
      totalMembers: totalCount,
      greenCount: summaryMap.get("GREEN") || 0,
      amberCount: summaryMap.get("AMBER") || 0,
      redCount: summaryMap.get("RED") || 0,
      greyCount: summaryMap.get("GREY") || 0,
      averageScore: Math.round((avgResult._avg.totalScore || 0) * 10) / 10,
    };

    // Calculate ranks based on the full sorted list for the page offset
    const baseRank = (query.page - 1) * query.limit + 1;

    // Transform scores to response format
    const members: TrafficLightMember[] = scores.map((score, index) => {
      const attendanceColor = getMetricColor(
        Number(score.attendanceRate),
        rules.attendance.thresholds
      );
      const oneToOneColor = getMetricColor(
        Number(score.oneToOnePerWeek),
        rules.one_to_one.thresholds
      );
      const ceuColor = getMetricColor(
        Number(score.ceuPerWeek),
        rules.ceu.thresholds
      );
      const referralColor = getMetricColor(
        Number(score.referralsPerWeek),
        rules.referral.thresholds
      );
      const tyfcbColor = getMetricColor(
        Number(score.tyfcbRatio),
        rules.tyfcb.thresholds
      );
      const visitorColor = getMetricColor(
        score.visitorCount,
        rules.visitor.thresholds
      );
      const sponsorColor = getMetricColor(
        score.sponsorCount,
        rules.sponsor.thresholds
      );

      return {
        rank: baseRank + index,
        memberId: score.memberId,
        memberName: `${score.member.firstName} ${score.member.lastName}`,
        company: score.member.company,
        totalScore: score.totalScore,
        colorStatus: score.colorStatus.toLowerCase(),
        metrics: {
          attendance: {
            rate: Number(score.attendanceRate),
            rawValue: Number(score.attendanceRate),
            score: score.attendanceScore,
            maxScore: rules.attendance.maxScore,
            color: attendanceColor,
          },
          oneToOne: {
            perWeek: Number(score.oneToOnePerWeek),
            rawValue: Number(score.oneToOnePerWeek),
            score: score.oneToOneScore,
            maxScore: rules.one_to_one.maxScore,
            color: oneToOneColor,
          },
          ceu: {
            perWeek: Number(score.ceuPerWeek),
            rawValue: Number(score.ceuPerWeek),
            score: score.ceuScore,
            maxScore: rules.ceu.maxScore,
            color: ceuColor,
          },
          referral: {
            perWeek: Number(score.referralsPerWeek),
            rawValue: Number(score.referralsPerWeek),
            score: score.referralScore,
            maxScore: rules.referral.maxScore,
            color: referralColor,
          },
          tyfcb: {
            ratio: Number(score.tyfcbRatio),
            rawValue: Number(score.tyfcbRatio),
            score: score.tyfcbScore,
            maxScore: rules.tyfcb.maxScore,
            color: tyfcbColor,
            tyfcbValue: tyfcbValueMap.get(score.memberId) ? Number(tyfcbValueMap.get(score.memberId)) : undefined,
            membershipFee: chapterData?.membershipFee ? Number(chapterData.membershipFee) : undefined,
            currency: chapterData?.currency,
          },
          visitor: {
            count: score.visitorCount,
            rawValue: score.visitorCount,
            score: score.visitorScore,
            maxScore: rules.visitor.maxScore,
            color: visitorColor,
          },
          sponsor: {
            count: score.sponsorCount,
            rawValue: score.sponsorCount,
            score: score.sponsorScore,
            maxScore: rules.sponsor.maxScore,
            color: sponsorColor,
          },
        },
      };
    });

    const headers = new Headers();
    headers.set("X-Robots-Tag", "noindex, nofollow");
    headers.set("Cache-Control", "private, no-store");

    return NextResponse.json({
      data: {
        reportPeriod: {
          startMonth,
          endMonth,
          monthsCount,
          periodReset: resolvedPeriod.wasReset,
        },
        members,
        summary: summaryData,
        pagination: {
          page: query.page,
          limit: query.limit,
          total: totalCount,
          totalPages: Math.ceil(totalCount / query.limit),
        },
      },
    }, { headers });
  } catch (error) {
    if (error instanceof Error && error.name === "ZodError") {
      return NextResponse.json(
        { error: "Validation error", details: error },
        { status: 400 }
      );
    }

    console.error("Error fetching public scores data:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}

function getMonthsBetween(startMonth: string, endMonth: string): number {
  const [startYear, startMo] = startMonth.split("-").map(Number);
  const [endYear, endMo] = endMonth.split("-").map(Number);

  return (endYear - startYear) * 12 + (endMo - startMo) + 1;
}

function getSortField(sortBy: string): string {
  const fieldMap: Record<string, string> = {
    rank: "totalScore",
    memberName: "member",
    totalScore: "totalScore",
    attendance: "attendanceScore",
    oneToOne: "oneToOneScore",
    ceu: "ceuScore",
    referral: "referralScore",
    tyfcb: "tyfcbScore",
    visitor: "visitorScore",
    sponsor: "sponsorScore",
  };
  return fieldMap[sortBy] || "totalScore";
}

function getMetricColor(value: number, thresholds: { minValue: number; maxValue: number | null; color: string; score?: number }[]): string {
  const thresholdsWithScore = thresholds.map(t => ({ ...t, score: t.score ?? 0 }));
  const threshold = findMatchingThreshold(value, thresholdsWithScore);
  return threshold?.color || TRAFFIC_LIGHT_COLORS.GREY;
}
