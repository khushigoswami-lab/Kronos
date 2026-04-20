import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import type { Prisma } from "@prisma/client";

interface RouteParams {
  params: Promise<{ chapterId: string; slideId: string }>;
}

// POST /api/chapters/:chapterId/slide-definitions/:slideId/clone
// Duplicates a SlideDefinition with a new unique slideKey, "(Copy)" label
// suffix, inherits section/templateKey/config/isEnabled/slideType, and is
// placed immediately after the source in displayOrder.
export async function POST(_request: NextRequest, { params }: RouteParams) {
  try {
    const session = await auth();
    const { chapterId, slideId } = await params;

    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    if (session.user.role === "CHAPTER_ADMIN" && session.user.chapterId !== chapterId) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const src = await prisma.slideDefinition.findUnique({ where: { id: slideId } });
    if (!src || src.chapterId !== chapterId) {
      return NextResponse.json({ error: "Slide definition not found" }, { status: 404 });
    }

    // Shift all later slides down by 1 to make room for the clone immediately
    // after the source.
    await prisma.slideDefinition.updateMany({
      where: { chapterId, displayOrder: { gt: src.displayOrder } },
      data: { displayOrder: { increment: 1 } },
    });

    const clone = await prisma.slideDefinition.create({
      data: {
        chapterId,
        slideKey: `${src.slideKey}__clone_${Date.now()}`,
        label: `${src.label} (Copy)`,
        slideType: src.slideType,
        section: src.section,
        templateKey: src.templateKey,
        isEnabled: src.isEnabled,
        isCustom: true,
        displayOrder: src.displayOrder + 1,
        config: (src.config ?? {}) as Prisma.InputJsonValue,
      },
    });

    return NextResponse.json({ data: clone }, { status: 201 });
  } catch (error) {
    console.error("Error cloning slide definition:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
