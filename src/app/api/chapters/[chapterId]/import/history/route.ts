/**
 * Import History API Endpoint
 * GET /api/chapters/:chapterId/import/history
 *
 * Returns import history for a chapter.
 */

import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { userMayAccessChapterRoute } from "@/lib/chapter-api-access";
import { prisma } from "@/lib/prisma";
import { z } from "zod";

interface RouteParams {
  params: Promise<{ chapterId: string }>;
}

const querySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(10),
});

// GET /api/chapters/:chapterId/import/history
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

    // Parse query parameters
    const { searchParams } = new URL(request.url);
    const query = querySchema.parse({
      page: searchParams.get("page") || 1,
      limit: searchParams.get("limit") || 10,
    });

    // Get import history with pagination
    const [batches, totalCount] = await Promise.all([
      prisma.importBatch.findMany({
        where: { chapterId },
        include: {
          importedByUser: {
            select: {
              firstName: true,
              lastName: true,
            },
          },
        },
        orderBy: { importedAt: "desc" },
        skip: (query.page - 1) * query.limit,
        take: query.limit,
      }),
      prisma.importBatch.count({
        where: { chapterId },
      }),
    ]);

    const history = batches.map((batch) => ({
      id: batch.id,
      reportMonth: batch.reportMonth,
      reportType: batch.reportType,
      fileName: batch.fileName,
      rowsTotal: batch.rowsTotal,
      rowsSuccessful: batch.rowsSuccessful,
      rowsFailed: batch.rowsFailed,
      importedAt: batch.importedAt.toISOString(),
      importedBy: `${batch.importedByUser.firstName} ${batch.importedByUser.lastName}`,
      status: batch.rowsFailed > 0 ? "partial" : "success",
    }));

    return NextResponse.json({
      data: history,
      pagination: {
        page: query.page,
        limit: query.limit,
        total: totalCount,
        totalPages: Math.ceil(totalCount / query.limit),
      },
    });
  } catch (error) {
    if (error instanceof Error && error.name === "ZodError") {
      return NextResponse.json(
        { error: "Validation error", details: error },
        { status: 400 }
      );
    }

    console.error("Error fetching import history:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
