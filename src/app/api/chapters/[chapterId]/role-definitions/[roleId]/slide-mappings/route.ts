import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { z } from "zod";

interface RouteParams {
  params: Promise<{ chapterId: string; roleId: string }>;
}

const ALLOWED_TEMPLATES = [
  "single_person",
  "multi_person",
  // Legacy (kept for backward compat with existing data)
  "side_by_side",
  "grid",
  "committee",
] as const;

const mappingSchema = z.object({
  mappings: z.array(
    z.object({
      slideTemplateKey: z.enum(ALLOWED_TEMPLATES),
      slideId: z.string().min(1),
      displayOrder: z.number().int().min(0).default(0),
      displayMode: z.enum(["ROLE_TITLE", "COMPANY_INFO", "MEMBER_NAME"]).default("COMPANY_INFO"),
    })
  ),
});

// GET /api/chapters/:chapterId/role-definitions/:roleId/slide-mappings
export async function GET(request: NextRequest, { params }: RouteParams) {
  try {
    const session = await auth();
    const { chapterId, roleId } = await params;

    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    if (
      session.user.role === "CHAPTER_ADMIN" &&
      session.user.chapterId !== chapterId
    ) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    // Verify role belongs to this chapter
    const role = await prisma.roleDefinition.findFirst({
      where: { id: roleId, chapterId },
    });
    if (!role) {
      return NextResponse.json({ error: "Role not found" }, { status: 404 });
    }

    const mappings = await prisma.roleSlideMapping.findMany({
      where: { roleDefinitionId: roleId },
      orderBy: { displayOrder: "asc" },
    });

    return NextResponse.json({ data: mappings });
  } catch (error) {
    console.error("Error fetching slide mappings:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}

// PUT /api/chapters/:chapterId/role-definitions/:roleId/slide-mappings
export async function PUT(request: NextRequest, { params }: RouteParams) {
  try {
    const session = await auth();
    const { chapterId, roleId } = await params;

    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    if (
      session.user.role === "CHAPTER_ADMIN" &&
      session.user.chapterId !== chapterId
    ) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    // Verify role belongs to this chapter
    const role = await prisma.roleDefinition.findFirst({
      where: { id: roleId, chapterId },
    });
    if (!role) {
      return NextResponse.json({ error: "Role not found" }, { status: 404 });
    }

    const body = await request.json();
    const parsed = mappingSchema.parse(body);

    await prisma.$transaction(async (tx) => {
      await tx.roleSlideMapping.deleteMany({
        where: { roleDefinitionId: roleId },
      });

      if (parsed.mappings.length > 0) {
        await tx.roleSlideMapping.createMany({
          data: parsed.mappings.map((m) => ({
            roleDefinitionId: roleId,
            slideTemplateKey: m.slideTemplateKey,
            slideId: m.slideId,
            displayOrder: m.displayOrder,
            displayMode: m.displayMode,
          })),
        });
      }
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { error: "Validation error", details: error.flatten() },
        { status: 400 }
      );
    }
    console.error("Error saving slide mappings:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
