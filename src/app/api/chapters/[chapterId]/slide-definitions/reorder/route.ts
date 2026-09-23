import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { userMayAccessChapterRoute } from "@/lib/chapter-api-access";
import { getSessionUser } from "@/lib/auth/get-session-user";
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
    const session = await auth();
    const { chapterId } = await params;

    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    if (session.user.role !== "SUPER_ADMIN" && !(session.user.planKeys ?? []).includes("ppt")) {
      return NextResponse.json(
        { error: "This chapter does not have the ppt plan." },
        { status: 403 }
      );
    }

    if (
      session.user.role === "CHAPTER_ADMIN" &&
      !(await userMayAccessChapterRoute(session.user, chapterId))
    ) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const body = await request.json();
    const { orderedIds } = reorderSchema.parse(body);

    // R11 / M34 — reorder counts as an edit too (the row's displayOrder
    // changed); stamp updatedBy so the edit-history badge reflects whoever
    // dragged the slide.
    const actor = await getSessionUser();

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
          data: { displayOrder: index + 1, updatedBy: actor?.id ?? null },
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
