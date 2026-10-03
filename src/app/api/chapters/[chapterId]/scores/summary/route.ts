/**
 * Summary Analytics API
 * GET /api/chapters/:chapterId/scores/summary
 *
 * Returns comprehensive analytics data for charts and dashboards.
 */

import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { authorizeChapterAction } from "@/lib/authorization/chapter-action";
import { enforceChapterModulePolicy } from "@/lib/authorization/chapter-module-action";
import { prisma } from "@/lib/prisma";
import { ColorStatus } from "@prisma/client";
import { z } from "zod";
import { TRAFFIC_LIGHT_COLORS } from "@/lib/constants/colors";

interface RouteParams {
  params: Promise<{ chapterId: string }>;
}

const querySchema = z.object({
  startMonth: z.string().regex(/^\d{4}-\d{2}$/).optional(),
  endMonth: z.string().regex(/^\d{4}-\d{2}$/).optional(),
});

interface MonthlyAverage {
  month: string;
  average: number;
  memberCount: number;
}

interface ColorDistribution {
  green: number;
  amber: number;
  red: number;
  grey: number;
}

interface MetricAverage {
  average: number;
  maxPossible: number;
  percentOfMax: number;
}

interface TopPerformer {
  memberId: string;
  name: string;
  company: string;
  totalScore: number;
  color: string;
}

interface NeedsAttention {
  memberId: string;
  name: string;
  company: string;
  totalScore: number;
  color: string;
  issue: "low" | "declining";
}

interface MostImproved {
  memberId: string;
  name: string;
  company: string;
  improvement: number;
  previousScore: number;
  currentScore: number;
}

interface OverallStats {
  totalMembers: number;
  activeMembers: number;
  chapterAverage: number;
  previousPeriodAverage: number | null;
  change: number | null;
  trend: "improving" | "declining" | "stable";
}

interface SummaryData {
  monthlyAverages: MonthlyAverage[];
  colorDistribution: ColorDistribution;
  metricAverages: Record<string, MetricAverage>;
  topPerformers: TopPerformer[];
  needsAttention: NeedsAttention[];
  mostImproved: MostImproved[];
  overallStats: OverallStats;
}

// GET /api/chapters/:chapterId/scores/summary
export async function GET(request: NextRequest, { params }: RouteParams) {
  try {
    const { chapterId } = await params;
    const session = await auth();

    const authorization = await authorizeChapterAction(session, chapterId, "member.read");
    if (!authorization.ok) return authorization.response;
    const modulePolicy = await enforceChapterModulePolicy(authorization.actor, "member.read", "/summary");
    if (!modulePolicy.ok) return modulePolicy.response;

    // Verify chapter exists
    const chapter = await prisma.chapter.findUnique({
      where: { id: chapterId },
    });

    if (!chapter) {
      return NextResponse.json({ error: "Chapter not found" }, { status: 404 });
    }

    // Parse query parameters
    const { searchParams } = new URL(request.url);
    const query = querySchema.parse({
      startMonth: searchParams.get("startMonth") || undefined,
      endMonth: searchParams.get("endMonth") || undefined,
    });

    // Determine date range (default to last 12 months)
    const now = new Date();
    const endMonth = query.endMonth || `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;

    let startMonth: string;
    if (query.startMonth) {
      startMonth = query.startMonth;
    } else {
      // Default to 12 months ago
      const startDate = new Date(now.getFullYear(), now.getMonth() - 11, 1);
      startMonth = `${startDate.getFullYear()}-${String(startDate.getMonth() + 1).padStart(2, "0")}`;
    }

    // Get all scores in the date range
    const scores = await prisma.monthlyScore.findMany({
      where: {
        chapterId,
        month: {
          gte: startMonth,
          lte: endMonth,
        },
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
      orderBy: { month: "asc" },
    });

    // Get active member count
    const activeMembers = await prisma.member.count({
      where: { chapterId, status: "ACTIVE" },
    });

    const totalMembers = await prisma.member.count({
      where: { chapterId },
    });

    // Calculate monthly averages
    const monthlyAverages = calculateMonthlyAverages(scores);

    // Calculate color distribution for the latest month with data
    const latestMonth = monthlyAverages.length > 0
      ? monthlyAverages[monthlyAverages.length - 1].month
      : endMonth;
    const colorDistribution = calculateColorDistribution(scores, latestMonth);

    // Calculate metric averages for the latest month
    const metricAverages = calculateMetricAverages(scores, latestMonth);

    // Get top performers (latest month)
    const topPerformers = getTopPerformers(scores, latestMonth, 5);

    // Get members needing attention
    const needsAttention = getNeedsAttention(scores, latestMonth, monthlyAverages);

    // Get most improved
    const mostImproved = getMostImproved(scores, monthlyAverages);

    // Calculate overall stats
    const overallStats = calculateOverallStats(
      scores,
      monthlyAverages,
      totalMembers,
      activeMembers
    );

    const summaryData: SummaryData = {
      monthlyAverages,
      colorDistribution,
      metricAverages,
      topPerformers,
      needsAttention,
      mostImproved,
      overallStats,
    };

    return NextResponse.json({
      data: summaryData,
    });
  } catch (error) {
    if (error instanceof Error && error.name === "ZodError") {
      return NextResponse.json(
        { error: "Validation error", details: error },
        { status: 400 }
      );
    }

    console.error("Error fetching summary data:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}

function calculateMonthlyAverages(scores: Array<{ month: string; totalScore: number }>): MonthlyAverage[] {
  const monthMap = new Map<string, { total: number; count: number }>();

  for (const score of scores) {
    const existing = monthMap.get(score.month) || { total: 0, count: 0 };
    existing.total += score.totalScore;
    existing.count += 1;
    monthMap.set(score.month, existing);
  }

  return Array.from(monthMap.entries())
    .map(([month, data]) => ({
      month,
      average: Math.round((data.total / data.count) * 10) / 10,
      memberCount: data.count,
    }))
    .sort((a, b) => a.month.localeCompare(b.month));
}

function calculateColorDistribution(
  scores: Array<{ month: string; colorStatus: ColorStatus }>,
  targetMonth: string
): ColorDistribution {
  const monthScores = scores.filter((s) => s.month === targetMonth);

  return {
    green: monthScores.filter((s) => s.colorStatus === "GREEN").length,
    amber: monthScores.filter((s) => s.colorStatus === "AMBER").length,
    red: monthScores.filter((s) => s.colorStatus === "RED").length,
    grey: monthScores.filter((s) => s.colorStatus === "GREY").length,
  };
}

function calculateMetricAverages(
  scores: Array<{
    month: string;
    attendanceScore: number;
    oneToOneScore: number;
    ceuScore: number;
    referralScore: number;
    tyfcbScore: number;
    visitorScore: number;
    sponsorScore: number;
  }>,
  targetMonth: string
): Record<string, MetricAverage> {
  const monthScores = scores.filter((s) => s.month === targetMonth);

  if (monthScores.length === 0) {
    return getEmptyMetricAverages();
  }

  const maxScores = {
    attendance: 10,
    oneToOne: 20,
    ceu: 10,
    referral: 25,
    tyfcb: 5,
    visitor: 25,
    sponsor: 5,
  };

  const sums = {
    attendance: 0,
    oneToOne: 0,
    ceu: 0,
    referral: 0,
    tyfcb: 0,
    visitor: 0,
    sponsor: 0,
  };

  for (const score of monthScores) {
    sums.attendance += score.attendanceScore;
    sums.oneToOne += score.oneToOneScore;
    sums.ceu += score.ceuScore;
    sums.referral += score.referralScore;
    sums.tyfcb += score.tyfcbScore;
    sums.visitor += score.visitorScore;
    sums.sponsor += score.sponsorScore;
  }

  const count = monthScores.length;

  return {
    attendance: createMetricAverage(sums.attendance / count, maxScores.attendance),
    oneToOne: createMetricAverage(sums.oneToOne / count, maxScores.oneToOne),
    ceu: createMetricAverage(sums.ceu / count, maxScores.ceu),
    referral: createMetricAverage(sums.referral / count, maxScores.referral),
    tyfcb: createMetricAverage(sums.tyfcb / count, maxScores.tyfcb),
    visitor: createMetricAverage(sums.visitor / count, maxScores.visitor),
    sponsor: createMetricAverage(sums.sponsor / count, maxScores.sponsor),
  };
}

function createMetricAverage(average: number, maxPossible: number): MetricAverage {
  return {
    average: Math.round(average * 10) / 10,
    maxPossible,
    percentOfMax: Math.round((average / maxPossible) * 1000) / 10,
  };
}

function getEmptyMetricAverages(): Record<string, MetricAverage> {
  return {
    attendance: { average: 0, maxPossible: 10, percentOfMax: 0 },
    oneToOne: { average: 0, maxPossible: 20, percentOfMax: 0 },
    ceu: { average: 0, maxPossible: 10, percentOfMax: 0 },
    referral: { average: 0, maxPossible: 25, percentOfMax: 0 },
    tyfcb: { average: 0, maxPossible: 5, percentOfMax: 0 },
    visitor: { average: 0, maxPossible: 25, percentOfMax: 0 },
    sponsor: { average: 0, maxPossible: 5, percentOfMax: 0 },
  };
}

function getTopPerformers(
  scores: Array<{
    month: string;
    totalScore: number;
    colorStatus: ColorStatus;
    member: { id: string; firstName: string; lastName: string; company: string };
  }>,
  targetMonth: string,
  limit: number
): TopPerformer[] {
  const monthScores = scores.filter((s) => s.month === targetMonth);

  return monthScores
    .sort((a, b) => b.totalScore - a.totalScore)
    .slice(0, limit)
    .map((s) => ({
      memberId: s.member.id,
      name: `${s.member.firstName} ${s.member.lastName}`,
      company: s.member.company,
      totalScore: s.totalScore,
      color: colorStatusToHex(s.colorStatus),
    }));
}

function getNeedsAttention(
  scores: Array<{
    month: string;
    totalScore: number;
    colorStatus: ColorStatus;
    member: { id: string; firstName: string; lastName: string; company: string };
  }>,
  targetMonth: string,
  monthlyAverages: MonthlyAverage[]
): NeedsAttention[] {
  const monthScores = scores.filter((s) => s.month === targetMonth);
  const result: NeedsAttention[] = [];

  // Get low performers (red in current month)
  const lowPerformers = monthScores
    .filter((s) => s.colorStatus === "RED")
    .sort((a, b) => a.totalScore - b.totalScore)
    .slice(0, 5)
    .map((s) => ({
      memberId: s.member.id,
      name: `${s.member.firstName} ${s.member.lastName}`,
      company: s.member.company,
      totalScore: s.totalScore,
      color: colorStatusToHex(s.colorStatus),
      issue: "low" as const,
    }));

  result.push(...lowPerformers);

  // Check for declining members (compare with previous months)
  if (monthlyAverages.length >= 2) {
    const prevMonthIndex = monthlyAverages.findIndex((m) => m.month === targetMonth) - 1;
    if (prevMonthIndex >= 0) {
      const prevMonth = monthlyAverages[prevMonthIndex].month;
      const prevScores = new Map(
        scores
          .filter((s) => s.month === prevMonth)
          .map((s) => [s.member.id, s.totalScore])
      );

      const declining = monthScores
        .filter((s) => {
          const prev = prevScores.get(s.member.id);
          return prev !== undefined && s.totalScore < prev - 10;
        })
        .filter((s) => !result.some((r) => r.memberId === s.member.id))
        .slice(0, 3)
        .map((s) => ({
          memberId: s.member.id,
          name: `${s.member.firstName} ${s.member.lastName}`,
          company: s.member.company,
          totalScore: s.totalScore,
          color: colorStatusToHex(s.colorStatus),
          issue: "declining" as const,
        }));

      result.push(...declining);
    }
  }

  return result.slice(0, 5);
}

function getMostImproved(
  scores: Array<{
    month: string;
    totalScore: number;
    member: { id: string; firstName: string; lastName: string; company: string };
  }>,
  monthlyAverages: MonthlyAverage[]
): MostImproved[] {
  if (monthlyAverages.length < 2) return [];

  const latestMonth = monthlyAverages[monthlyAverages.length - 1].month;
  const earlierMonth = monthlyAverages.length >= 3
    ? monthlyAverages[monthlyAverages.length - 3].month
    : monthlyAverages[0].month;

  const latestScores = new Map(
    scores
      .filter((s) => s.month === latestMonth)
      .map((s) => [s.member.id, { score: s.totalScore, member: s.member }])
  );

  const earlierScores = new Map(
    scores
      .filter((s) => s.month === earlierMonth)
      .map((s) => [s.member.id, s.totalScore])
  );

  const improvements: MostImproved[] = [];

  for (const [memberId, current] of latestScores) {
    const previous = earlierScores.get(memberId);
    if (previous !== undefined) {
      const improvement = current.score - previous;
      if (improvement > 0) {
        improvements.push({
          memberId,
          name: `${current.member.firstName} ${current.member.lastName}`,
          company: current.member.company,
          improvement: Math.round(improvement * 10) / 10,
          previousScore: previous,
          currentScore: current.score,
        });
      }
    }
  }

  return improvements
    .sort((a, b) => b.improvement - a.improvement)
    .slice(0, 3);
}

function calculateOverallStats(
  scores: Array<{ month: string; totalScore: number }>,
  monthlyAverages: MonthlyAverage[],
  totalMembers: number,
  activeMembers: number
): OverallStats {
  if (monthlyAverages.length === 0) {
    return {
      totalMembers,
      activeMembers,
      chapterAverage: 0,
      previousPeriodAverage: null,
      change: null,
      trend: "stable",
    };
  }

  const currentAverage = monthlyAverages[monthlyAverages.length - 1].average;
  let previousPeriodAverage: number | null = null;
  let change: number | null = null;
  let trend: "improving" | "declining" | "stable" = "stable";

  if (monthlyAverages.length >= 2) {
    previousPeriodAverage = monthlyAverages[monthlyAverages.length - 2].average;
    change = Math.round((currentAverage - previousPeriodAverage) * 10) / 10;

    if (change > 2) {
      trend = "improving";
    } else if (change < -2) {
      trend = "declining";
    }
  }

  return {
    totalMembers,
    activeMembers,
    chapterAverage: currentAverage,
    previousPeriodAverage,
    change,
    trend,
  };
}

function colorStatusToHex(status: ColorStatus): string {
  const colorMap: Record<string, string> = {
    GREEN: TRAFFIC_LIGHT_COLORS.GREEN,
    AMBER: TRAFFIC_LIGHT_COLORS.AMBER,
    RED: TRAFFIC_LIGHT_COLORS.RED,
    GREY: TRAFFIC_LIGHT_COLORS.GREY,
  };
  return colorMap[status] || TRAFFIC_LIGHT_COLORS.GREY;
}
