import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { authorizeChapterAction } from "@/lib/authorization/chapter-action";
import { enforceChapterModulePolicy } from "@/lib/authorization/chapter-module-action";
import { prisma } from "@/lib/prisma";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { applyChapterDesignationReconciliation, ChapterDesignationReconcileError, lockAndReadChapterDesignationScope, type DesiredChapterDesignation } from "@/lib/roles/chapter-designation-reconcile";
import { RoleSlideLinkError } from "@/lib/ppt/role-slide-link-preview";

interface RouteParams {
  params: Promise<{ chapterId: string }>;
}

const assignSchema = z.object({
  id: z.string().uuid().optional(),
  memberId: z.string().uuid(),
  roleDefinitionId: z.string().uuid(),
  isPrimary: z.boolean().optional(),
  title: z.string().max(120).nullable().optional(),
  order: z.number().int().min(0).max(10000).optional(),
}).strict();

const bulkSchema = z.object({
  assignments: z.array(assignSchema),
}).strict();

// GET /api/chapters/:chapterId/designations
export async function GET(request: NextRequest, { params }: RouteParams) {
  try {
    const session = await auth();
    const { chapterId } = await params;

    const access = await authorizeChapterAction(session, chapterId, "member.read");
    if (!access.ok) return access.response;
    const pptPolicy = await enforceChapterModulePolicy(access.actor, "ppt.read");
    if (!pptPolicy.ok) return pptPolicy.response;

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
            status: true,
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

    const access = await authorizeChapterAction(session, chapterId, "assignments.manage");
    if (!access.ok) return access.response;

    const body: unknown = await request.json();

    // R11 / M34 — every designation write stamps `updatedBy` so the
    // /slide-manager DESIGNATION row's badge can MAX(slide, mapping,
    // designation) timestamps and resolve the latest editor.
    if (body && typeof body === "object" && "assignments" in body) {
      const parsed = bulkSchema.parse(body);

      await prisma.$transaction((tx) => applyChapterDesignationReconciliation(tx, {
        scope: { kind: "CHAPTER", chapterId },
        desired: parsed.assignments.map((assignment, index) => ({
          ...assignment,
          title: assignment.title ?? null,
          isPrimary: assignment.isPrimary ?? false,
          order: assignment.order ?? index,
        })),
        actorUserId: access.actor.userId,
        canManageProtectedRoles: access.actor.capabilities.includes("roles.manage"),
        requestId: request.headers.get("x-request-id"),
      }));
      const rows = await prisma.chapterDesignation.findMany({
        where: { chapterId },
        select: { id: true, memberId: true, roleDefinitionId: true, title: true, isPrimary: true, order: true },
        orderBy: [{ roleDefinitionId: "asc" }, { order: "asc" }, { id: "asc" }],
      });
      return NextResponse.json({ data: rows, count: rows.length });
    }

    // The legacy single-assignment command becomes a complete, locked member
    // snapshot before reaching the canonical writer. That keeps every other
    // active and historical holder row intact.
    const parsed = assignSchema.parse(body);
    const designationId = await prisma.$transaction(async (tx) => {
      const scope = { kind: "MEMBER" as const, chapterId, memberId: parsed.memberId };
      const current = await lockAndReadChapterDesignationScope(tx, scope);
      const retained = current.map((row) => ({
        id: row.id,
        memberId: row.memberId,
        roleDefinitionId: row.roleDefinitionId,
        title: row.title,
        isPrimary: row.isPrimary,
        order: row.order,
      }));
      const exactTitle = parsed.title ?? null;
      const sameHolder = current.filter((row) => row.roleDefinitionId === parsed.roleDefinitionId);
      const exactTuple = sameHolder.filter((row) => row.title === exactTitle);
      let targetId = parsed.id;
      let desired: DesiredChapterDesignation[];

      if (parsed.id) {
        const existing = current.find((row) => row.id === parsed.id);
        if (!existing) throw new ChapterDesignationReconcileError("An existing designation ID must belong to the selected chapter and member.");
        desired = retained.map((row) => row.id === existing.id ? {
          ...row,
          memberId: parsed.memberId,
          roleDefinitionId: parsed.roleDefinitionId,
          title: parsed.title !== undefined ? parsed.title : existing.title,
          isPrimary: parsed.isPrimary !== undefined ? parsed.isPrimary : existing.isPrimary,
          order: parsed.order ?? existing.order,
        } : row);
      } else {
        if (exactTuple.length > 1) throw new ChapterDesignationReconcileError("Legacy designation matching is ambiguous. Reload the current assignment IDs.");
        if (sameHolder.length && exactTuple.length === 0) throw new ChapterDesignationReconcileError("A title change for an existing holder requires its designation ID.");
        const existing = exactTuple[0];
        targetId = existing?.id;
        const target = {
          ...(existing ? { id: existing.id } : {}),
          memberId: parsed.memberId,
          roleDefinitionId: parsed.roleDefinitionId,
          title: exactTitle,
          isPrimary: parsed.isPrimary ?? existing?.isPrimary ?? false,
          order: parsed.order ?? existing?.order ?? 0,
        };
        desired = existing
          ? retained.map((row) => row.id === existing.id ? target : row)
          : [...retained, target];
      }

      await applyChapterDesignationReconciliation(tx, {
        scope,
        desired,
        actorUserId: access.actor.userId,
        canManageProtectedRoles: access.actor.capabilities.includes("roles.manage"),
        requestId: request.headers.get("x-request-id"),
      });

      if (targetId) return targetId;
      const created = await tx.chapterDesignation.findMany({
        where: { chapterId, memberId: parsed.memberId, roleDefinitionId: parsed.roleDefinitionId, title: exactTitle },
        select: { id: true },
      });
      if (created.length !== 1) throw new ChapterDesignationReconcileError("The new designation could not be identified safely.");
      return created[0].id;
    });
    const designation = await prisma.chapterDesignation.findUniqueOrThrow({
      where: { id: designationId },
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
    if (error instanceof ChapterDesignationReconcileError || error instanceof RoleSlideLinkError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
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

    const access = await authorizeChapterAction(session, chapterId, "assignments.manage");
    if (!access.ok) return access.response;

    const body = await request.json();
    const designationId = z.object({ designationId: z.string().uuid() }).strict().parse(body).designationId;

    await prisma.$transaction(async (tx) => {
      const target = await tx.chapterDesignation.findFirst({
        where: { id: designationId, chapterId },
        select: { memberId: true },
      });
      if (!target) throw new ChapterDesignationReconcileError("Designation not found in the selected chapter.");
      const scope = { kind: "MEMBER" as const, chapterId, memberId: target.memberId };
      const current = await lockAndReadChapterDesignationScope(tx, scope);
      if (!current.some((designation) => designation.id === designationId)) {
        throw new ChapterDesignationReconcileError("Designation not found in the selected chapter.");
      }
      await applyChapterDesignationReconciliation(tx, {
        scope,
        desired: current
          .filter((designation) => designation.id !== designationId)
          .map((designation) => ({
            id: designation.id,
            memberId: designation.memberId,
            roleDefinitionId: designation.roleDefinitionId,
            title: designation.title,
            isPrimary: designation.isPrimary,
            order: designation.order,
          })),
        actorUserId: access.actor.userId,
        canManageProtectedRoles: access.actor.capabilities.includes("roles.manage"),
        requestId: request.headers.get("x-request-id"),
      });
      if (await tx.chapterDesignation.findUnique({ where: { id: designationId }, select: { id: true } })) {
        throw new ChapterDesignationReconcileError("Inactive role assignments are readonly.");
      }
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    if (error instanceof z.ZodError) return NextResponse.json({ error: "Validation error", details: error.flatten() }, { status: 400 });
    if (error instanceof ChapterDesignationReconcileError || error instanceof RoleSlideLinkError) return NextResponse.json({ error: error.message }, { status: error.status });
    console.error("Error deleting designation:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
