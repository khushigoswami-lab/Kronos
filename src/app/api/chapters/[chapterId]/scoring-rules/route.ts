import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { userMayAccessChapterRoute } from "@/lib/chapter-api-access";
import { prisma } from "@/lib/prisma";
import {
  updateScoringRulesSchema,
  DEFAULT_SCORING_RULES,
  DEFAULT_TOTAL_SCORE_THRESHOLDS,
  METRIC_NAMES,
} from "@/lib/validations/scoring-rules";
import { Prisma } from "@prisma/client";

interface RouteParams {
  params: Promise<{ chapterId: string }>;
}

// GET /api/chapters/:chapterId/scoring-rules - Get chapter rules (with fallback to global)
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

    // Verify chapter exists
    const chapter = await prisma.chapter.findUnique({
      where: { id: chapterId },
    });

    if (!chapter) {
      return NextResponse.json({ error: "Chapter not found" }, { status: 404 });
    }

    // Fetch chapter-specific rules
    const chapterRules = await prisma.scoringRule.findMany({
      where: { chapterId },
      orderBy: { metricName: "asc" },
    });

    // If chapter has custom rules, return them
    if (chapterRules.length > 0) {
      return NextResponse.json({
        data: {
          rules: chapterRules.map((rule) => ({
            id: rule.id,
            metricName: rule.metricName,
            thresholds: rule.thresholds,
            maxScore: rule.maxScore,
            measurementPeriod: rule.measurementPeriod,
            isActive: rule.isActive,
          })),
          totalScoreThresholds: DEFAULT_TOTAL_SCORE_THRESHOLDS,
          isCustom: true,
          chapterId,
        },
      });
    }

    // Otherwise, fetch global rules
    const globalRules = await prisma.scoringRule.findMany({
      where: { chapterId: null },
      orderBy: { metricName: "asc" },
    });

    // If global rules exist, return them
    if (globalRules.length > 0) {
      return NextResponse.json({
        data: {
          rules: globalRules.map((rule) => ({
            id: rule.id,
            metricName: rule.metricName,
            thresholds: rule.thresholds,
            maxScore: rule.maxScore,
            measurementPeriod: rule.measurementPeriod,
            isActive: rule.isActive,
          })),
          totalScoreThresholds: DEFAULT_TOTAL_SCORE_THRESHOLDS,
          isCustom: false,
          chapterId,
        },
      });
    }

    // Return defaults if no rules exist
    const defaultRules = METRIC_NAMES.map((metricName) => ({
      metricName,
      ...DEFAULT_SCORING_RULES[metricName],
    }));

    return NextResponse.json({
      data: {
        rules: defaultRules,
        totalScoreThresholds: DEFAULT_TOTAL_SCORE_THRESHOLDS,
        isCustom: false,
        isDefault: true,
        chapterId,
      },
    });
  } catch (error) {
    console.error("Error fetching chapter scoring rules:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}

// PUT /api/chapters/:chapterId/scoring-rules - Set chapter custom rules
export async function PUT(request: NextRequest, { params }: RouteParams) {
  try {
    const { chapterId } = await params;
    const session = await auth();

    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    // Super admin can set rules for any chapter, chapter admin for their own
    if (
      session.user.role !== "SUPER_ADMIN" &&
      !((session.user.role === "CHAPTER_ADMIN" && (await userMayAccessChapterRoute(session.user, chapterId))))
    ) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    // Verify chapter exists
    const chapter = await prisma.chapter.findUnique({
      where: { id: chapterId },
    });

    if (!chapter) {
      return NextResponse.json({ error: "Chapter not found" }, { status: 404 });
    }

    const body = await request.json();

    // Check for reset to global defaults
    if (body.resetToGlobal === true) {
      await prisma.scoringRule.deleteMany({
        where: { chapterId },
      });

      return NextResponse.json({
        data: {
          message: "Chapter rules reset to global defaults",
          isCustom: false,
          chapterId,
        },
      });
    }

    const data = updateScoringRulesSchema.parse(body);

    // Validate thresholds for each rule
    for (const rule of data.rules) {
      const sortedThresholds = [...rule.thresholds].sort(
        (a, b) => b.minValue - a.minValue
      );

      for (let i = 0; i < sortedThresholds.length - 1; i++) {
        const current = sortedThresholds[i];
        const next = sortedThresholds[i + 1];

        if (current.maxValue !== null && current.maxValue <= next.minValue) {
          return NextResponse.json(
            { error: `Invalid threshold range for ${rule.metricName}` },
            { status: 400 }
          );
        }
      }

      const maxThresholdScore = Math.max(...rule.thresholds.map((t) => t.score));
      if (maxThresholdScore > rule.maxScore) {
        return NextResponse.json(
          { error: `Threshold score exceeds maxScore for ${rule.metricName}` },
          { status: 400 }
        );
      }
    }

    // Upsert all rules in a transaction
    await prisma.$transaction(async (tx) => {
      for (const rule of data.rules) {
        const existingRule = await tx.scoringRule.findFirst({
          where: {
            chapterId,
            metricName: rule.metricName,
          },
        });

        if (existingRule) {
          await tx.scoringRule.update({
            where: { id: existingRule.id },
            data: {
              thresholds: rule.thresholds as unknown as Prisma.InputJsonValue,
              maxScore: rule.maxScore,
              measurementPeriod: rule.measurementPeriod,
              isActive: rule.isActive,
            },
          });
        } else {
          await tx.scoringRule.create({
            data: {
              chapterId,
              metricName: rule.metricName,
              thresholds: rule.thresholds as unknown as Prisma.InputJsonValue,
              maxScore: rule.maxScore,
              measurementPeriod: rule.measurementPeriod,
              isActive: rule.isActive,
            },
          });
        }
      }
    });

    // Fetch updated rules
    const updatedRules = await prisma.scoringRule.findMany({
      where: { chapterId },
      orderBy: { metricName: "asc" },
    });

    return NextResponse.json({
      data: {
        rules: updatedRules.map((rule) => ({
          id: rule.id,
          metricName: rule.metricName,
          thresholds: rule.thresholds,
          maxScore: rule.maxScore,
          measurementPeriod: rule.measurementPeriod,
          isActive: rule.isActive,
        })),
        totalScoreThresholds: DEFAULT_TOTAL_SCORE_THRESHOLDS,
        isCustom: true,
        chapterId,
      },
    });
  } catch (error) {
    if (error instanceof Error && error.name === "ZodError") {
      return NextResponse.json(
        { error: "Validation error", details: error },
        { status: 400 }
      );
    }

    console.error("Error updating chapter scoring rules:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
