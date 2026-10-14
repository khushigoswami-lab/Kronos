import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { authorizeChapterAction } from "@/lib/authorization/chapter-action";
import { prisma } from "@/lib/prisma";
import { z } from "zod";

interface RouteParams {
  params: Promise<{ chapterId: string }>;
}

const restoreSchema = z.object({
  slideIds: z.array(z.string().min(1)).min(1),
});

// POST /api/chapters/:chapterId/slide-definitions/restore
export async function POST(request: NextRequest, { params }: RouteParams) {
  try {
    const { chapterId } = await params;
    const authorization = await authorizeChapterAction(await auth(), chapterId, "ppt.edit");
    if (!authorization.ok) return authorization.response;

    const body = await request.json();
    const { slideIds } = restoreSchema.parse(body);

    // Verify all slides belong to this chapter
    const slides = await prisma.slideDefinition.findMany({
      where: { id: { in: slideIds }, chapterId },
      select: { id: true, isArchived: true, label: true },
    });

    if (slides.length === 0) {
      return NextResponse.json({ error: "No matching slide definitions found" }, { status: 404 });
    }

    const restoredIds = slides.map(s => s.id);

    await prisma.slideDefinition.updateMany({
      where: { id: { in: restoredIds }, chapterId },
      data: {
        isArchived: false,
        isEnabled: true,
        updatedBy: authorization.actor.userId,
      },
    });

    return NextResponse.json({
      success: true,
      restoredSlideIds: restoredIds,
      count: restoredIds.length,
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: "Validation error", details: error.flatten() }, { status: 400 });
    }
    console.error("Error restoring slide definitions:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
