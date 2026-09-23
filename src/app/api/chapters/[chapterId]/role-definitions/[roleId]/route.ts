import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { userMayAccessChapterRoute } from "@/lib/chapter-api-access";
import { getSessionUser } from "@/lib/auth/get-session-user";
import { prisma } from "@/lib/prisma";
import { Prisma } from "@prisma/client";
import { z } from "zod";

interface RouteParams {
  params: Promise<{ chapterId: string; roleId: string }>;
}

const updateRoleSchema = z.object({
  name: z.string().min(1).max(100).optional(),
  allowMultiple: z.boolean().optional(),
  frequency: z.enum(["WEEKLY", "MONTHLY", "TENURE"]).optional(),
  isActive: z.boolean().optional(),
  maxPerSlide: z.number().int().min(1).max(50).optional(),
  maxSlidePages: z.number().int().min(1).max(20).nullable().optional(),
  displayMode: z.enum(["ROLE_TITLE", "COMPANY_INFO", "MEMBER_NAME", "BLANK"]).optional(),
});

// GET /api/chapters/:chapterId/role-definitions/:roleId
export async function GET(request: NextRequest, { params }: RouteParams) {
  try {
    const session = await auth();
    const { chapterId, roleId } = await params;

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

    const role = await prisma.roleDefinition.findFirst({
      where: { id: roleId, chapterId },
      include: {
        designations: {
          include: {
            member: {
              select: {
                id: true,
                firstName: true,
                lastName: true,
                company: true,
                category: true,
              },
            },
          },
          orderBy: { order: "asc" },
        },
        slideMappings: { orderBy: { displayOrder: "asc" } },
      },
    });

    if (!role) {
      return NextResponse.json({ error: "Role definition not found" }, { status: 404 });
    }

    return NextResponse.json({ data: role });
  } catch (error) {
    console.error("Error fetching role definition:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

// PUT /api/chapters/:chapterId/role-definitions/:roleId
export async function PUT(request: NextRequest, { params }: RouteParams) {
  try {
    const session = await auth();
    const { chapterId, roleId } = await params;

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
    const parsed = updateRoleSchema.parse(body);

    // Verify the role belongs to this chapter
    const existing = await prisma.roleDefinition.findFirst({
      where: { id: roleId, chapterId },
    });

    if (!existing) {
      return NextResponse.json({ error: "Role definition not found" }, { status: 404 });
    }

    // R11 / M34 — stamp the editing admin so /slide-manager DESIGNATION
    // rows reflect "Updated <time> by <name>" via the joined max-timestamp.
    const actor = await getSessionUser();

    const role = await prisma.roleDefinition.update({
      where: { id: roleId },
      data: { ...parsed, updatedBy: actor?.id ?? null },
    });

    return NextResponse.json({ data: role });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: "Validation error", details: error.flatten() }, { status: 400 });
    }
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return NextResponse.json(
        { error: "A role with this name already exists in this chapter" },
        { status: 409 },
      );
    }
    console.error("Error updating role definition:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

// DELETE /api/chapters/:chapterId/role-definitions/:roleId
// Permanently removes a role definition; only allowed when inactive to prevent losing active assignments silently.
export async function DELETE(request: NextRequest, { params }: RouteParams) {
  try {
    const session = await auth();
    const { chapterId, roleId } = await params;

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

    const existing = await prisma.roleDefinition.findFirst({
      where: { id: roleId, chapterId },
    });

    if (!existing) {
      return NextResponse.json({ error: "Role definition not found" }, { status: 404 });
    }

    if (existing.isActive) {
      return NextResponse.json(
        { error: "Deactivate the role before deleting it" },
        { status: 409 }
      );
    }

    await prisma.roleDefinition.delete({ where: { id: roleId } });

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Error deleting role definition:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
