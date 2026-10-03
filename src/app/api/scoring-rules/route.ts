import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { authorizePlatformAction } from "@/lib/authorization/chapter-action";
import { prisma } from "@/lib/prisma";
import {
  updateScoringRulesSchema,
  DEFAULT_SCORING_RULES,
  DEFAULT_TOTAL_SCORE_THRESHOLDS,
  METRIC_NAMES,
} from "@/lib/validations/scoring-rules";
import { Prisma } from "@prisma/client";

// GET /api/scoring-rules - Get global default rules
export async function GET() {
  try {
    const session = await auth();

    const authorization = await authorizePlatformAction(session, "scoring-rules.read");
    if (!authorization.ok) return authorization.response;

    // Fetch global rules (chapterId = null)
    const rules = await prisma.scoringRule.findMany({
      where: { chapterId: null },
      orderBy: { metricName: "asc" },
    });

    // If no global rules exist, return defaults
    if (rules.length === 0) {
      const defaultRules = METRIC_NAMES.map((metricName) => ({
        metricName,
        ...DEFAULT_SCORING_RULES[metricName],
      }));

      return NextResponse.json({
        data: {
          rules: defaultRules,
          totalScoreThresholds: DEFAULT_TOTAL_SCORE_THRESHOLDS,
          isDefault: true,
        },
      });
    }

    return NextResponse.json({
      data: {
        rules: rules.map((rule) => ({
          id: rule.id,
          metricName: rule.metricName,
          thresholds: rule.thresholds,
          maxScore: rule.maxScore,
          measurementPeriod: rule.measurementPeriod,
          isActive: rule.isActive,
        })),
        totalScoreThresholds: DEFAULT_TOTAL_SCORE_THRESHOLDS,
        isDefault: false,
      },
    });
  } catch (error) {
    console.error("Error fetching scoring rules:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}

// PUT /api/scoring-rules - Update global rules (super_admin only)
export async function PUT(request: NextRequest) {
  try {
    const session = await auth();

    const authorization = await authorizePlatformAction(session, "scoring-rules.manage");
    if (!authorization.ok) return authorization.response;

    const body = await request.json();
    const data = updateScoringRulesSchema.parse(body);

    // Validate thresholds for each rule
    for (const rule of data.rules) {
      // Thresholds should be in descending order by minValue
      const sortedThresholds = [...rule.thresholds].sort(
        (a, b) => b.minValue - a.minValue
      );

      // Check for proper ordering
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

      // Check max score doesn't exceed limit
      const maxThresholdScore = Math.max(...rule.thresholds.map((t) => t.score));
      if (maxThresholdScore > rule.maxScore) {
        return NextResponse.json(
          { error: `Threshold score exceeds maxScore for ${rule.metricName}` },
          { status: 400 }
        );
      }
    }

    // Update all rules in a transaction
    await prisma.$transaction(async (tx) => {
      for (const rule of data.rules) {
        // Find existing global rule for this metric
        const existingRule = await tx.scoringRule.findFirst({
          where: {
            chapterId: null,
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
              chapterId: null,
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
      where: { chapterId: null },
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
      },
    });
  } catch (error) {
    if (error instanceof Error && error.name === "ZodError") {
      return NextResponse.json(
        { error: "Validation error", details: error },
        { status: 400 }
      );
    }

    console.error("Error updating scoring rules:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
