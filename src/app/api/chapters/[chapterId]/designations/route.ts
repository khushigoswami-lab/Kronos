import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { ChapterRole } from "@prisma/client";
import { z } from "zod";

interface RouteParams {
  params: Promise<{ chapterId: string }>;
}

const assignSchema = z.object({
  memberId: z.string().uuid(),
  role: z.nativeEnum(ChapterRole),
  isPrimary: z.boolean().default(false),
});

const bulkSchema = z.object({
  assignments: z.array(assignSchema),
});

// GET /api/chapters/:chapterId/designations
export async function GET(request: NextRequest, { params }: RouteParams) {
  try {
    const session = await auth();
    const { chapterId } = await params;

    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    if (session.user.role === "CHAPTER_ADMIN" && session.user.chapterId !== chapterId) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const designations = await prisma.chapterDesignation.findMany({
      where: { chapterId },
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
      orderBy: [{ role: "asc" }, { isPrimary: "desc" }, { order: "asc" }],
    });

    // Group by role for easier frontend consumption
    const byRole: Record<string, typeof designations> = {};
    for (const d of designations) {
      if (!byRole[d.role]) byRole[d.role] = [];
      byRole[d.role].push(d);
    }

    return NextResponse.json({ data: designations, byRole });
  } catch (error) {
    console.error("Error fetching designations:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

// POST /api/chapters/:chapterId/designations
// Assigns a role to a member (or updates if exists)
export async function POST(request: NextRequest, { params }: RouteParams) {
  try {
    const session = await auth();
    const { chapterId } = await params;

    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    if (session.user.role === "CHAPTER_ADMIN" && session.user.chapterId !== chapterId) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const body = await request.json();

    // Support both single assignment and bulk
    if (body.assignments) {
      const parsed = bulkSchema.parse(body);

      // Delete all existing designations for this chapter and replace
      await prisma.$transaction(async (tx) => {
        await tx.chapterDesignation.deleteMany({ where: { chapterId } });

        if (parsed.assignments.length > 0) {
          await tx.chapterDesignation.createMany({
            data: parsed.assignments.map((a, i) => ({
              chapterId,
              memberId: a.memberId,
              role: a.role,
              isPrimary: a.isPrimary,
              order: i,
            })),
          });
        }
      });

      return NextResponse.json({ success: true, count: parsed.assignments.length });
    }

    // Single assignment
    const parsed = assignSchema.parse(body);

    const designation = await prisma.chapterDesignation.upsert({
      where: {
        chapterId_memberId_role: {
          chapterId,
          memberId: parsed.memberId,
          role: parsed.role,
        },
      },
      create: {
        chapterId,
        memberId: parsed.memberId,
        role: parsed.role,
        isPrimary: parsed.isPrimary,
      },
      update: {
        isPrimary: parsed.isPrimary,
      },
      include: {
        member: {
          select: { id: true, firstName: true, lastName: true, company: true },
        },
      },
    });

    return NextResponse.json({ data: designation });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: "Validation error", details: error.flatten() }, { status: 400 });
    }
    console.error("Error saving designation:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

// DELETE /api/chapters/:chapterId/designations
// Body: { memberId, role }
export async function DELETE(request: NextRequest, { params }: RouteParams) {
  try {
    const session = await auth();
    const { chapterId } = await params;

    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await request.json();
    const { memberId, role } = body;

    if (!memberId || !role) {
      return NextResponse.json({ error: "memberId and role required" }, { status: 400 });
    }

    await prisma.chapterDesignation.delete({
      where: {
        chapterId_memberId_role: { chapterId, memberId, role },
      },
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Error deleting designation:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
