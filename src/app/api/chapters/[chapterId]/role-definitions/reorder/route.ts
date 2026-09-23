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
  orderedIds: z.array(z.string().uuid()),
});

// PUT /api/chapters/:chapterId/role-definitions/reorder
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
    const parsed = reorderSchema.parse(body);

    // Verify all role IDs belong to this chapter
    const count = await prisma.roleDefinition.count({
      where: { id: { in: parsed.orderedIds }, chapterId },
    });
    if (count !== parsed.orderedIds.length) {
      return NextResponse.json({ error: "Invalid role IDs for this chapter" }, { status: 400 });
    }

    // R11 / M34 — reorder counts as an edit; stamp updatedBy on each touched
    // role so /slide-manager DESIGNATION badges reflect the reordering admin.
    const actor = await getSessionUser();

    await prisma.$transaction(
      parsed.orderedIds.map((id, index) =>
        prisma.roleDefinition.update({
          where: { id },
          data: { displayOrder: index, updatedBy: actor?.id ?? null },
        })
      )
    );

    return NextResponse.json({ success: true });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: "Validation error", details: error.flatten() }, { status: 400 });
    }
    console.error("Error reordering role definitions:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
