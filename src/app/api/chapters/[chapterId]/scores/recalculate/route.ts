import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { authorizeChapterAction } from "@/lib/authorization/chapter-action";
import { prisma } from "@/lib/prisma";
import { recalculateAllScores } from "@/lib/scoring/calculator";

interface RouteParams {
  params: Promise<{ chapterId: string }>;
}

// POST /api/chapters/:chapterId/scores/recalculate
export async function POST(request: NextRequest, { params }: RouteParams) {
  try {
    const { chapterId } = await params;
    const session = await auth();

    const authorization = await authorizeChapterAction(session, chapterId, "traffic-lights.edit");
    if (!authorization.ok) return authorization.response;
    if (authorization.actor.role !== "SUPER_ADMIN") {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    // Verify chapter exists
    const chapter = await prisma.chapter.findUnique({
      where: { id: chapterId },
    });

    if (!chapter) {
      return NextResponse.json({ error: "Chapter not found" }, { status: 404 });
    }

    console.log(`Starting score recalculation for chapter: ${chapter.name}`);

    const result = await recalculateAllScores(chapterId);

    console.log(`Recalculation complete: ${result.monthsProcessed} months, ${result.membersProcessed} members`);

    return NextResponse.json({
      success: true,
      monthsProcessed: result.monthsProcessed,
      membersProcessed: result.membersProcessed,
      chapterName: chapter.name,
    });
  } catch (error) {
    console.error("Error recalculating scores:", error);
    return NextResponse.json(
      {
        error: "Internal server error",
        message: error instanceof Error ? error.message : "Unknown error",
      },
      { status: 500 }
    );
  }
}
