import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { authorizeChapterAction } from "@/lib/authorization/chapter-action";
import { prisma } from "@/lib/prisma";
import { z } from "zod";

interface RouteParams {
  params: Promise<{ chapterId: string }>;
}

const reorderSchema = z.object({
  orderedIds: z.array(z.string().min(1)),
});

// PUT /api/chapters/:chapterId/slide-definitions/reorder
export async function PUT(request: NextRequest, { params }: RouteParams) {
  try {
    const { chapterId } = await params;
    const authorization = await authorizeChapterAction(await auth(), chapterId, "ppt.edit");
    if (!authorization.ok) return authorization.response;

    const body = await request.json();
    const { orderedIds } = reorderSchema.parse(body);

    // R11 / M34 — reorder counts as an edit too (the row's displayOrder
    // changed); stamp updatedBy so the edit-history badge reflects whoever
    // dragged the slide.
    // Verify all slide IDs belong to this chapter to prevent cross-tenant IDOR tampering
    const count = await prisma.slideDefinition.count({
      where: { id: { in: orderedIds }, chapterId },
    });
    if (count !== orderedIds.length) {
      return NextResponse.json(
        { error: "One or more slide IDs do not belong to this chapter" },
        { status: 400 }
      );
    }

    // Update display order in a transaction
    await prisma.$transaction(
      orderedIds.map((id, index) =>
        prisma.slideDefinition.updateMany({
          where: { id, chapterId },
          data: { displayOrder: index + 1, updatedBy: authorization.actor.userId },
        })
      )
    );

    return NextResponse.json({ success: true });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: "Validation error", details: error.flatten() }, { status: 400 });
    }
    console.error("Error reordering slide definitions:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
