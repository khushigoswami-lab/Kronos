import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { isChapterOperator } from "@/lib/authorization";
import { updateLtUserSchema } from "@/lib/validations/lt-user";

type RouteParams = { params: Promise<{ chapterId: string; userId: string }> };

// GET /api/chapters/[chapterId]/lt-users/[userId]
export async function GET(_request: NextRequest, { params }: RouteParams) {
  try {
    const session = await auth();
    const { chapterId, userId } = await params;

    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    if (!(await isChapterOperator(session.user, chapterId))) {
      return NextResponse.json({ error: "Forbidden: Chapter Admin access required" }, { status: 403 });
    }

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

    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    if (!(await isChapterOperator(session.user, chapterId))) {
      return NextResponse.json({ error: "Forbidden: Chapter Admin access required" }, { status: 403 });
    }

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

    const { email, phone, status, roleDefinitionIds, allowedPages } = parsed.data;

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

    // Validate roleDefinitionIds if provided
    if (roleDefinitionIds && roleDefinitionIds.length > 0) {
      const validRoles = await prisma.roleDefinition.findMany({
        where: {
          id: { in: roleDefinitionIds },
          chapterId,
        },
      });
      if (validRoles.length !== roleDefinitionIds.length) {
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

      // 3. Update designations if provided
      if (targetUser.memberId && roleDefinitionIds !== undefined) {
        await tx.chapterDesignation.deleteMany({
          where: { chapterId, memberId: targetUser.memberId },
        });

        for (let i = 0; i < roleDefinitionIds.length; i++) {
          await tx.chapterDesignation.create({
            data: {
              chapterId,
              memberId: targetUser.memberId,
              roleDefinitionId: roleDefinitionIds[i],
              order: i,
              isPrimary: i === 0,
            },
          });
        }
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
    console.error("Error updating LT user:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

// DELETE /api/chapters/[chapterId]/lt-users/[userId] — Delete/deactivate LT account
export async function DELETE(_request: NextRequest, { params }: RouteParams) {
  try {
    const session = await auth();
    const { chapterId, userId } = await params;

    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    if (!(await isChapterOperator(session.user, chapterId))) {
      return NextResponse.json({ error: "Forbidden: Chapter Admin access required" }, { status: 403 });
    }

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

    // Delete the User login record (leaves the Member record and designations intact)
    await prisma.user.delete({
      where: { id: userId },
    });

    return NextResponse.json({
      ok: true,
      message: "LT account login deleted successfully",
    });
  } catch (error) {
    console.error("Error deleting LT user:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
