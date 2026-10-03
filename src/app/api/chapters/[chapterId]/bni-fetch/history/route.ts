/**
 * BNI Fetch History API Endpoint
 * GET /api/chapters/:chapterId/bni-fetch/history - Get fetch history
 */

import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { userMayAccessChapterRoute } from "@/lib/chapter-api-access";
import { prisma } from "@/lib/prisma";
import { BniReportType } from "@prisma/client";
import { fetchAttemptError } from "@/lib/bni-automation/operator-error";

interface RouteParams {
  params: Promise<{ chapterId: string }>;
}

// GET /api/chapters/:chapterId/bni-fetch/history
export async function GET(request: NextRequest, { params }: RouteParams) {
  try {
    const { chapterId } = await params;
    const session = await auth();

    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    // Check authorization
    if (
      session.user.role === "CHAPTER_ADMIN" &&
      !(await userMayAccessChapterRoute(session.user, chapterId))
    ) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    // Parse query parameters
    const { searchParams } = new URL(request.url);
    const limit = Math.min(parseInt(searchParams.get("limit") || "20", 10), 100);
    const offset = parseInt(searchParams.get("offset") || "0", 10);
    const reportType = searchParams.get("reportType") as BniReportType | null;

    // Build where clause
    const where: {
      chapterId: string;
      reportType?: BniReportType;
    } = { chapterId };

    if (reportType && ["PALMS", "SPONSOR", "SLIPS_AUDIT"].includes(reportType)) {
      where.reportType = reportType;
    }

    // Get total count
    const total = await prisma.bniFetchHistory.count({ where });

    // Get history records
    const history = await prisma.bniFetchHistory.findMany({
      where,
      orderBy: { completedAt: "desc" },
      skip: offset,
      take: limit,
      select: {
        id: true,
        reportType: true,
        reportMonth: true,
        success: true,
        errorMessage: true,
        fileSize: true,
        startedAt: true,
        completedAt: true,
        durationMs: true,
        importBatchId: true,
        importBatch: {
          select: {
            id: true,
            rowsSuccessful: true,
            rowsFailed: true,
          },
        },
      },
    });

    return NextResponse.json({
      history: history.map(({ errorMessage, ...entry }) => ({
        ...entry,
        error: fetchAttemptError(entry.success, errorMessage),
      })),
      pagination: {
        total,
        limit,
        offset,
        hasMore: offset + history.length < total,
      },
    });
  } catch (error) {
    console.error("Error fetching history:", error);
    return NextResponse.json(
      { error: "Failed to fetch history" },
      { status: 500 }
    );
  }
}
