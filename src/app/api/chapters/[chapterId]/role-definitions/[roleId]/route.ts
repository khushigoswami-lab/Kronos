import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { z } from "zod";

interface RouteParams {
  params: Promise<{ chapterId: string; roleId: string }>;
}

const updateRoleSchema = z.object({
  name: z.string().min(1).max(100).optional(),
  allowMultiple: z.boolean().optional(),
  frequency: z.enum(["WEEKLY", "MONTHLY", "TENURE"]).optional(),
  isActive: z.boolean().optional(),
});

// GET /api/chapters/:chapterId/role-definitions/:roleId
export async function GET(request: NextRequest, { params }: RouteParams) {
  try {
    const session = await auth();
    const { chapterId, roleId } = await params;

    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    if (session.user.role === "CHAPTER_ADMIN" && session.user.chapterId !== chapterId) {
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

    if (session.user.role === "CHAPTER_ADMIN" && session.user.chapterId !== chapterId) {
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

    const role = await prisma.roleDefinition.update({
      where: { id: roleId },
      data: parsed,
    });

    return NextResponse.json({ data: role });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: "Validation error", details: error.flatten() }, { status: 400 });
    }
    console.error("Error updating role definition:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
