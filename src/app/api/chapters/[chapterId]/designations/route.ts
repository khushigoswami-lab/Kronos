import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { getSessionUser } from "@/lib/auth/get-session-user";
import { prisma } from "@/lib/prisma";
import { Prisma } from "@prisma/client";
import { z } from "zod";

interface RouteParams {
  params: Promise<{ chapterId: string }>;
}

const assignSchema = z.object({
  memberId: z.string().uuid(),
  roleDefinitionId: z.string().uuid(),
  isPrimary: z.boolean().default(false),
  title: z.string().trim().max(120).nullable().optional(),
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

    if (session.user.role !== "SUPER_ADMIN" && !(session.user.planKeys ?? []).includes("ppt")) {
      return NextResponse.json(
        { error: "This chapter does not have the ppt plan." },
        { status: 403 }
      );
    }

    if (session.user.role === "CHAPTER_ADMIN" && session.user.chapterId !== chapterId) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const designations = await prisma.chapterDesignation.findMany({
      where: { chapterId },
      include: {
        roleDefinition: {
          select: {
            id: true,
            name: true,
            slug: true,
            allowMultiple: true,
            frequency: true,
            displayOrder: true,
            maxPerSlide: true,
            displayMode: true,
          },
        },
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
      orderBy: [
        { roleDefinition: { displayOrder: "asc" } },
        { order: "asc" },
        { isPrimary: "desc" },
      ],
    });

    // Group by roleDefinitionId for easier frontend consumption
    const byRole: Record<string, typeof designations> = {};
    for (const d of designations) {
      if (!byRole[d.roleDefinitionId]) byRole[d.roleDefinitionId] = [];
      byRole[d.roleDefinitionId].push(d);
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

    if (session.user.role !== "SUPER_ADMIN" && !(session.user.planKeys ?? []).includes("ppt")) {
      return NextResponse.json(
        { error: "This chapter does not have the ppt plan." },
        { status: 403 }
      );
    }

    if (session.user.role === "CHAPTER_ADMIN" && session.user.chapterId !== chapterId) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const body = await request.json();

    // R11 / M34 — every designation write stamps `updatedBy` so the
    // /slide-manager DESIGNATION row's badge can MAX(slide, mapping,
    // designation) timestamps and resolve the latest editor.
    const actor = await getSessionUser();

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
              roleDefinitionId: a.roleDefinitionId,
              isPrimary: a.isPrimary,
              order: i,
              title: a.title ?? null,
              updatedBy: actor?.id ?? null,
            })),
          });
        }
      });

      return NextResponse.json({ success: true, count: parsed.assignments.length });
    }

    // Single assignment — manual findFirst + update/create (compound unique index is expression-based)
    const parsed = assignSchema.parse(body);

    const existing = await prisma.chapterDesignation.findFirst({
      where: {
        chapterId,
        roleDefinitionId: parsed.roleDefinitionId,
        memberId: parsed.memberId,
        title: parsed.title ?? null,
      },
    });

    const designation = existing
      ? await prisma.chapterDesignation.update({
          where: { id: existing.id },
          data: {
            isPrimary: parsed.isPrimary,
            title: parsed.title ?? null,
            updatedBy: actor?.id ?? null,
          },
          include: {
            roleDefinition: {
              select: {
                id: true, name: true, slug: true, allowMultiple: true,
                frequency: true, displayOrder: true, maxPerSlide: true, displayMode: true,
              },
            },
            member: { select: { id: true, firstName: true, lastName: true, company: true } },
          },
        })
      : await prisma.chapterDesignation.create({
          data: {
            chapterId,
            memberId: parsed.memberId,
            roleDefinitionId: parsed.roleDefinitionId,
            isPrimary: parsed.isPrimary,
            title: parsed.title ?? null,
            updatedBy: actor?.id ?? null,
          },
          include: {
            roleDefinition: {
              select: {
                id: true, name: true, slug: true, allowMultiple: true,
                frequency: true, displayOrder: true, maxPerSlide: true, displayMode: true,
              },
            },
            member: { select: { id: true, firstName: true, lastName: true, company: true } },
          },
        });

    return NextResponse.json({ data: designation });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: "Validation error", details: error.flatten() }, { status: 400 });
    }
    // P2002 = unique constraint violation. In practice this only fires when two
    // assignments for the same (chapter, role, member) share a normalized title.
    // The UI should block this before save; if it still reaches us, surface a
    // meaningful message instead of a generic 500.
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return NextResponse.json(
        { error: "Two assignments share the same member and sub-role. Give each a distinct sub-role title." },
        { status: 409 },
      );
    }
    console.error("Error saving designation:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

// DELETE /api/chapters/:chapterId/designations
// Body: { designationId }
export async function DELETE(request: NextRequest, { params }: RouteParams) {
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

    const body = await request.json();
    const { designationId } = body;

    if (!designationId) {
      return NextResponse.json({ error: "designationId required" }, { status: 400 });
    }

    await prisma.chapterDesignation.delete({
      where: {
        id: designationId,
        chapterId,
      },
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Error deleting designation:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
