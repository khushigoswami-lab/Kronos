/**
 * Evolution Report API
 * GET /api/chapters/:chapterId/scores/evolution
 *
 * Returns month-over-month scores for all members with trends and averages.
 */

import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { authorizeChapterAction } from "@/lib/authorization/chapter-action";
import { enforceChapterModulePolicy } from "@/lib/authorization/chapter-module-action";
import { prisma } from "@/lib/prisma";
import { ColorStatus } from "@prisma/client";
import { z } from "zod";
import { DEFAULT_TOTAL_SCORE_THRESHOLDS } from "@/lib/validations/scoring-rules";
import { TRAFFIC_LIGHT_COLORS, COLOR_STATUS_HEX } from "@/lib/constants/colors";

interface RouteParams {
  params: Promise<{ chapterId: string }>;
}

const querySchema = z.object({
  year: z.coerce.number().int().min(2020).max(2100).optional(),
  startMonth: z.string().regex(/^\d{4}-\d{2}$/).optional(),
  endMonth: z.string().regex(/^\d{4}-\d{2}$/).optional(),
  sortBy: z.enum(["name", "average"]).default("average"),
  sortOrder: z.enum(["asc", "desc"]).default("desc"),
});

type TrendType = "improving" | "declining" | "stable";

interface MonthScore {
  totalScore: number | null;
  color: string;
}

interface MemberEvolution {
  memberId: string;
  memberName: string;
  company: string;
  scores: Record<string, MonthScore>;
  average: number | null;
  averageColor: string;
  trend: TrendType;
  trendData: {
    firstHalfAvg: number | null;
    secondHalfAvg: number | null;
    change: number | null;
  };
}

interface EvolutionSummary {
  chapterAverage: number;
  improvingCount: number;
  decliningCount: number;
  stableCount: number;
}

// GET /api/chapters/:chapterId/scores/evolution
export async function GET(request: NextRequest, { params }: RouteParams) {
  try {
    const { chapterId } = await params;
    const session = await auth();

    const authorization = await authorizeChapterAction(session, chapterId, "member.read");
    if (!authorization.ok) return authorization.response;
    const modulePolicy = await enforceChapterModulePolicy(authorization.actor, "member.read", "/evolution");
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
      year: searchParams.get("year") || undefined,
      startMonth: searchParams.get("startMonth") || undefined,
      endMonth: searchParams.get("endMonth") || undefined,
      sortBy: searchParams.get("sortBy") || "average",
      sortOrder: searchParams.get("sortOrder") || "desc",
    });

    // Determine date range
    let startMonth: string;
    let endMonth: string;
    let year: number;

    if (query.year) {
      year = query.year;
      startMonth = `${year}-01`;
      endMonth = `${year}-12`;
    } else if (query.startMonth && query.endMonth) {
      startMonth = query.startMonth;
      endMonth = query.endMonth;
      year = parseInt(startMonth.split("-")[0], 10);
    } else {
      // Default to rolling 6 months ending at current month
      const now = new Date();
      year = now.getFullYear();
      const currentMonth = now.getMonth() + 1; // 1-based
      endMonth = `${year}-${String(currentMonth).padStart(2, "0")}`;
      // Go back 5 months for a 6-month window
      let startMo = currentMonth - 5;
      let startYr = year;
      while (startMo <= 0) {
        startMo += 12;
        startYr--;
      }
      startMonth = `${startYr}-${String(startMo).padStart(2, "0")}`;
    }

    // Generate list of months in range
    const months = generateMonthRange(startMonth, endMonth);

    // Get all active members
    const members = await prisma.member.findMany({
      where: {
        chapterId,
        status: "ACTIVE",
      },
      select: {
        id: true,
        firstName: true,
        lastName: true,
        company: true,
      },
      orderBy: [{ lastName: "asc" }, { firstName: "asc" }],
    });

    // Get all scores for the date range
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
      select: {
        memberId: true,
        month: true,
        totalScore: true,
        colorStatus: true,
      },
    });

    // Build a map of scores by member and month
    const scoreMap = new Map<string, Map<string, { totalScore: number; colorStatus: ColorStatus }>>();
    for (const score of scores) {
      if (!scoreMap.has(score.memberId)) {
        scoreMap.set(score.memberId, new Map());
      }
      scoreMap.get(score.memberId)!.set(score.month, {
        totalScore: score.totalScore,
        colorStatus: score.colorStatus,
      });
    }

    // Build evolution data for each member
    const memberEvolutions: MemberEvolution[] = [];
    let totalChapterScore = 0;
    let totalChapterMonths = 0;
    let improvingCount = 0;
    let decliningCount = 0;
    let stableCount = 0;

    for (const member of members) {
      const memberScores = scoreMap.get(member.id) || new Map();
      const scoresObj: Record<string, MonthScore> = {};
      const scoreValues: number[] = [];

      // Build scores object for each month
      for (const month of months) {
        const scoreData = memberScores.get(month);
        if (scoreData) {
          scoresObj[month] = {
            totalScore: scoreData.totalScore,
            color: colorStatusToHex(scoreData.colorStatus),
          };
          scoreValues.push(scoreData.totalScore);
          totalChapterScore += scoreData.totalScore;
          totalChapterMonths++;
        } else {
          scoresObj[month] = {
            totalScore: null,
            color: TRAFFIC_LIGHT_COLORS.GREY, // Grey for no data
          };
        }
      }

      // Calculate average (excluding null months)
      const average = scoreValues.length > 0
        ? Math.round(scoreValues.reduce((a, b) => a + b, 0) / scoreValues.length)
        : null;

      // Calculate trend (compare first half vs second half)
      const midpoint = Math.floor(months.length / 2);
      const firstHalfMonths = months.slice(0, midpoint);
      const secondHalfMonths = months.slice(midpoint);

      const firstHalfScores = firstHalfMonths
        .map((m) => memberScores.get(m)?.totalScore)
        .filter((s): s is number => s !== undefined);
      const secondHalfScores = secondHalfMonths
        .map((m) => memberScores.get(m)?.totalScore)
        .filter((s): s is number => s !== undefined);

      const firstHalfAvg = firstHalfScores.length > 0
        ? Math.round(firstHalfScores.reduce((a, b) => a + b, 0) / firstHalfScores.length)
        : null;
      const secondHalfAvg = secondHalfScores.length > 0
        ? Math.round(secondHalfScores.reduce((a, b) => a + b, 0) / secondHalfScores.length)
        : null;

      let trend: TrendType = "stable";
      let change: number | null = null;

      if (firstHalfAvg !== null && secondHalfAvg !== null && firstHalfAvg > 0) {
        change = secondHalfAvg - firstHalfAvg;
        const percentChange = (change / firstHalfAvg) * 100;

        if (percentChange > 5) {
          trend = "improving";
          improvingCount++;
        } else if (percentChange < -5) {
          trend = "declining";
          decliningCount++;
        } else {
          stableCount++;
        }
      } else {
        stableCount++;
      }

      // Determine average color
      const averageColor = average !== null ? getColorForScore(average) : TRAFFIC_LIGHT_COLORS.GREY;

      memberEvolutions.push({
        memberId: member.id,
        memberName: `${member.firstName} ${member.lastName}`,
        company: member.company,
        scores: scoresObj,
        average,
        averageColor,
        trend,
        trendData: {
          firstHalfAvg,
          secondHalfAvg,
          change,
        },
      });
    }

    // Sort members
    memberEvolutions.sort((a, b) => {
      if (query.sortBy === "name") {
        const cmp = a.memberName.localeCompare(b.memberName);
        return query.sortOrder === "asc" ? cmp : -cmp;
      } else {
        // Sort by average
        const aAvg = a.average ?? -1;
        const bAvg = b.average ?? -1;
        return query.sortOrder === "asc" ? aAvg - bAvg : bAvg - aAvg;
      }
    });

    // Calculate chapter average
    const chapterAverage = totalChapterMonths > 0
      ? Math.round(totalChapterScore / totalChapterMonths)
      : 0;

    const summary: EvolutionSummary = {
      chapterAverage,
      improvingCount,
      decliningCount,
      stableCount,
    };

    const response = NextResponse.json({
      data: {
        year,
        months,
        members: memberEvolutions,
        summary,
      },
    });

    // Add caching headers for better performance
    // Cache for 5 minutes on browser, allow stale for 1 hour while revalidating
    response.headers.set(
      "Cache-Control",
      "private, max-age=300, stale-while-revalidate=3600"
    );

    return response;
  } catch (error) {
    if (error instanceof Error && error.name === "ZodError") {
      return NextResponse.json(
        { error: "Validation error", details: error },
        { status: 400 }
      );
    }

    console.error("Error fetching evolution data:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}

/**
 * Generate array of month strings between start and end
 */
function generateMonthRange(startMonth: string, endMonth: string): string[] {
  const months: string[] = [];
  const [startYear, startMo] = startMonth.split("-").map(Number);
  const [endYear, endMo] = endMonth.split("-").map(Number);

  let year = startYear;
  let month = startMo;

  while (year < endYear || (year === endYear && month <= endMo)) {
    months.push(`${year}-${String(month).padStart(2, "0")}`);
    month++;
    if (month > 12) {
      month = 1;
      year++;
    }
  }

  return months;
}

/**
 * Convert ColorStatus enum to hex color
 */
function colorStatusToHex(status: ColorStatus): string {
  const colorMap: Record<string, string> = {
    GREEN: TRAFFIC_LIGHT_COLORS.GREEN,
    AMBER: TRAFFIC_LIGHT_COLORS.AMBER,
    RED: TRAFFIC_LIGHT_COLORS.RED,
    GREY: TRAFFIC_LIGHT_COLORS.GREY,
  };
  return colorMap[status] || TRAFFIC_LIGHT_COLORS.GREY;
}

/**
 * Get color for a score value
 */
function getColorForScore(score: number): string {
  for (const threshold of DEFAULT_TOTAL_SCORE_THRESHOLDS) {
    if (
      score >= threshold.minValue &&
      (threshold.maxValue === null || score <= threshold.maxValue)
    ) {
      return threshold.color;
    }
  }
  return TRAFFIC_LIGHT_COLORS.GREY;
}
