import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { authorizeChapterAction } from "@/lib/authorization/chapter-action";
import { updateLtUserSchema } from "@/lib/validations/lt-user";
import { applyChapterDesignationReconciliation, ChapterDesignationReconcileError, lockAndReadChapterDesignationScope, type DesiredChapterDesignation } from "@/lib/roles/chapter-designation-reconcile";

type RouteParams = { params: Promise<{ chapterId: string; userId: string }> };

// GET /api/chapters/[chapterId]/lt-users/[userId]
export async function GET(_request: NextRequest, { params }: RouteParams) {
  try {
    const session = await auth();
    const { chapterId, userId } = await params;

    const access = await authorizeChapterAction(session, chapterId, "roles.manage");
    if (!access.ok) return access.response;

    const user = await prisma.user.findFirst({
      where: {
        id: userId,
        chapterId,
        role: "LT_MEMBER",
      },
      include: {
        member: {
          include: {
            designations: {
              include: {
                roleDefinition: true,
              },
            },
          },
        },
      },
    });

    if (!user) {
      return NextResponse.json({ error: "LT user not found" }, { status: 404 });
    }

    return NextResponse.json({
      data: {
        id: user.id,
        email: user.email,
        firstName: user.firstName,
        lastName: user.lastName,
        role: user.role,
        status: user.status,
        allowedPages: user.allowedPages ?? [],
        memberId: user.memberId,
        phone: user.member?.phone ?? null,
        designations: user.member?.designations.map((d) => ({
          id: d.id,
          roleDefinitionId: d.roleDefinitionId,
          name: d.roleDefinition.name,
          slug: d.roleDefinition.slug,
          title: d.title,
          isPrimary: d.isPrimary,
          order: d.order,
        })) ?? [],
      },
    });
  } catch (error) {
    console.error("Error fetching LT user:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

// PATCH /api/chapters/[chapterId]/lt-users/[userId] — Update LT user details/designations
export async function PATCH(request: NextRequest, { params }: RouteParams) {
  try {
    const session = await auth();
    const { chapterId, userId } = await params;

    const access = await authorizeChapterAction(session, chapterId, "roles.manage");
    if (!access.ok) return access.response;

    const targetUser = await prisma.user.findFirst({
      where: {
        id: userId,
        chapterId,
        role: "LT_MEMBER",
      },
      include: { member: true },
    });

    if (!targetUser) {
      return NextResponse.json({ error: "LT user not found" }, { status: 404 });
    }

    const body = await request.json().catch(() => null);
    const parsed = updateLtUserSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: "Validation failed", details: parsed.error.flatten() },
        { status: 400 },
      );
    }

    const { email, phone, status, roleDefinitionIds, assignments, allowedPages } = parsed.data;
    const selectedRoleIds = assignments ? [...new Set(assignments.map((assignment) => assignment.roleDefinitionId))] : roleDefinitionIds;

    // Check email collision if email is being updated
    if (email && email.toLowerCase() !== targetUser.email.toLowerCase()) {
      const existingEmail = await prisma.user.findUnique({
        where: { email: email.toLowerCase() },
      });
      if (existingEmail) {
        return NextResponse.json(
          { error: "A user with this email address already exists" },
          { status: 400 },
        );
      }
    }

    // Validate requested role IDs in this chapter. The canonical writer locks
    // them again with the member snapshot before it makes any change.
    let validRoles: Awaited<ReturnType<typeof prisma.roleDefinition.findMany>> = [];
    if (selectedRoleIds && selectedRoleIds.length > 0) {
      validRoles = await prisma.roleDefinition.findMany({
        where: {
          id: { in: selectedRoleIds },
          chapterId,
        },
      });
      if (validRoles.length !== selectedRoleIds.length) {
        return NextResponse.json(
          { error: "One or more selected roles are invalid for this chapter" },
          { status: 400 },
        );
      }
    }

    const updatedUser = await prisma.$transaction(async (tx) => {
      // 1. Update user fields
      const user = await tx.user.update({
        where: { id: userId },
        data: {
          ...(email && { email: email.toLowerCase() }),
          ...(status && { status }),
          ...(allowedPages !== undefined && { allowedPages }),
        },
      });

      // 2. Update member phone if provided
      if (targetUser.memberId && phone !== undefined) {
        await tx.member.update({
          where: { id: targetUser.memberId },
          data: { phone: phone || null },
        });
      }

      // 3. Reconcile exact assignment snapshots. Legacy role IDs retain every
      // selected existing row by ID, title, primary flag, and raw order; they
      // may add only active roles that do not already have a holder.
      if (targetUser.memberId && assignments !== undefined) {
        await applyChapterDesignationReconciliation(tx, {
          scope: { kind: "MEMBER", chapterId, memberId: targetUser.memberId },
          desired: assignments.map((assignment) => ({ ...assignment, memberId: targetUser.memberId! })),
          actorUserId: access.actor.userId,
          requestId: request.headers.get("x-request-id"),
        });
      } else if (targetUser.memberId && roleDefinitionIds !== undefined) {
        const scope = { kind: "MEMBER" as const, chapterId, memberId: targetUser.memberId };
        const current = await lockAndReadChapterDesignationScope(tx, scope);
        const selected = new Set(roleDefinitionIds);
        const roleById = new Map(validRoles.map((role) => [role.id, role]));
        const desired: DesiredChapterDesignation[] = current
          .filter((designation) => selected.has(designation.roleDefinitionId))
          .map((designation) => ({
            id: designation.id,
            memberId: designation.memberId,
            roleDefinitionId: designation.roleDefinitionId,
            title: designation.title,
            isPrimary: designation.isPrimary,
            order: designation.order,
          }));
        let nextOrder = Math.max(-1, ...current.map((designation) => designation.order)) + 1;
        for (const roleId of roleDefinitionIds) {
          if (current.some((designation) => designation.roleDefinitionId === roleId)) continue;
          const role = roleById.get(roleId);
          if (!role?.isActive) throw new ChapterDesignationReconcileError("Inactive roles cannot receive a new designation.");
          desired.push({
            memberId: targetUser.memberId,
            roleDefinitionId: roleId,
            title: null,
            isPrimary: current.length === 0 && desired.length === 0,
            order: nextOrder++,
          });
        }
        await applyChapterDesignationReconciliation(tx, {
          scope,
          desired,
          actorUserId: access.actor.userId,
          requestId: request.headers.get("x-request-id"),
        });
      }

      return user;
    });

    return NextResponse.json({
      data: {
        id: updatedUser.id,
        email: updatedUser.email,
        status: updatedUser.status,
        allowedPages: updatedUser.allowedPages,
      },
      message: "LT user updated successfully",
    });
  } catch (error) {
    if (error instanceof ChapterDesignationReconcileError) return NextResponse.json({ error: error.message }, { status: 409 });
    console.error("Error updating LT user:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

// DELETE /api/chapters/[chapterId]/lt-users/[userId] — Delete/deactivate LT account
export async function DELETE(_request: NextRequest, { params }: RouteParams) {
  try {
    const session = await auth();
    const { chapterId, userId } = await params;

    const access = await authorizeChapterAction(session, chapterId, "roles.manage");
    if (!access.ok) return access.response;

    const targetUser = await prisma.user.findFirst({
      where: {
        id: userId,
        chapterId,
        role: "LT_MEMBER",
      },
    });

    if (!targetUser) {
      return NextResponse.json({ error: "LT user not found" }, { status: 404 });
    }

    // Revoke the login while retaining the account, linked member, and role
    // history. A later explicit PATCH status=ACTIVE is the only re-enable path.
    await prisma.user.update({
      where: { id: userId },
      data: { status: "INACTIVE" },
    });

    return NextResponse.json({
      ok: true,
      message: "LT account login revoked successfully",
    });
  } catch (error) {
    console.error("Error deleting LT user:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
