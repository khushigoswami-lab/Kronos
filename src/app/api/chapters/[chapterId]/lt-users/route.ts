import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { isChapterOperator } from "@/lib/authorization";
import { createLtUserSchema } from "@/lib/validations/lt-user";
import { hashPassword, generateRandomPassword } from "@/lib/auth-utils";

type RouteParams = { params: Promise<{ chapterId: string }> };

// GET /api/chapters/[chapterId]/lt-users — List all LT accounts for this chapter
export async function GET(_request: NextRequest, { params }: RouteParams) {
  try {
    const session = await auth();
    const { chapterId } = await params;

    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    if (!(await isChapterOperator(session.user, chapterId))) {
      return NextResponse.json({ error: "Forbidden: Chapter Admin access required" }, { status: 403 });
    }

    const users = await prisma.user.findMany({
      where: {
        chapterId,
        role: "LT_MEMBER",
      },
      select: {
        id: true,
        email: true,
        firstName: true,
        lastName: true,
        role: true,
        status: true,
        allowedPages: true,
        lastLoginAt: true,
        createdAt: true,
        memberId: true,
        member: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            company: true,
            category: true,
            phone: true,
            designations: {
              select: {
                id: true,
                roleDefinitionId: true,
                title: true,
                isPrimary: true,
                order: true,
                roleDefinition: {
                  select: {
                    id: true,
                    name: true,
                    slug: true,
                    displayOrder: true,
                  },
                },
              },
            },
          },
        },
      },
      orderBy: { createdAt: "desc" },
    });

    const formatted = users.map((u) => ({
      id: u.id,
      email: u.email,
      firstName: u.firstName,
      lastName: u.lastName,
      role: u.role,
      status: u.status,
      allowedPages: u.allowedPages ?? [],
      lastLoginAt: u.lastLoginAt?.toISOString() ?? null,
      createdAt: u.createdAt.toISOString(),
      memberId: u.memberId,
      member: u.member
        ? {
            id: u.member.id,
            name: `${u.member.firstName} ${u.member.lastName}`.trim(),
            company: u.member.company,
            category: u.member.category,
            phone: u.member.phone,
            designations: u.member.designations.map((d) => ({
              id: d.id,
              roleDefinitionId: d.roleDefinitionId,
              name: d.roleDefinition.name,
              slug: d.roleDefinition.slug,
              title: d.title,
              isPrimary: d.isPrimary,
              order: d.order,
            })),
          }
        : null,
    }));

    return NextResponse.json({ data: formatted });
  } catch (error) {
    console.error("Error fetching LT users:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

// POST /api/chapters/[chapterId]/lt-users — Create an LT account for a chapter member
export async function POST(request: NextRequest, { params }: RouteParams) {
  try {
    const session = await auth();
    const { chapterId } = await params;

    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    if (!(await isChapterOperator(session.user, chapterId))) {
      return NextResponse.json({ error: "Forbidden: Chapter Admin access required" }, { status: 403 });
    }

    const body = await request.json().catch(() => null);
    const parsed = createLtUserSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: "Validation failed", details: parsed.error.flatten() },
        { status: 400 },
      );
    }

    const { memberId, email, password: rawPassword, phone, roleDefinitionIds, allowedPages } = parsed.data;

    // A login can be linked only to the requested chapter's active existing
    // member. Do not infer identities or reactivate a member through account
    // provisioning.
    const member = await prisma.member.findFirst({
      where: { id: memberId, chapterId },
    });

    if (!member) {
      const existingMember = await prisma.member.findUnique({
        where: { id: memberId },
        select: { chapterId: true, status: true },
      });
      if (existingMember?.chapterId === chapterId && existingMember.status !== "ACTIVE") {
        return NextResponse.json(
          { error: "Only active members can receive a Leadership Team login" },
          { status: 400 },
        );
      }
      return NextResponse.json(
        { error: "Member not found in this chapter" },
        { status: 404 },
      );
    }
    if (member.status !== "ACTIVE") {
      return NextResponse.json(
        { error: "Only active members can receive a Leadership Team login" },
        { status: 400 },
      );
    }

    // Check if member already has a user account
    const existingMemberUser = await prisma.user.findFirst({
      where: { memberId },
    });

    if (existingMemberUser) {
      return NextResponse.json(
        { error: "This member already has a login account" },
        { status: 409 },
      );
    }

    // Check if email already exists
    const existingEmail = await prisma.user.findUnique({
      where: { email: email.toLowerCase() },
    });

    if (existingEmail) {
      return NextResponse.json(
        { error: "A user with this email address already exists" },
        { status: 409 },
      );
    }

    // Validate that all roleDefinitionIds belong to this chapter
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

    const finalPassword = rawPassword && rawPassword.trim().length >= 8
      ? rawPassword.trim()
      : generateRandomPassword();

    const passwordHash = await hashPassword(finalPassword);

    const newUser = await prisma.$transaction(async (tx) => {
      // 1. Create the LT_MEMBER User
      const user = await tx.user.create({
        data: {
          email: email.toLowerCase(),
          passwordHash,
          role: "LT_MEMBER",
          chapterId,
          memberId: member.id,
          firstName: member.firstName,
          lastName: member.lastName,
          status: "ACTIVE",
          allowedPages: allowedPages ?? [],
        },
      });

      // 2. Update Member phone if provided
      if (phone !== undefined) {
        await tx.member.update({
          where: { id: member.id },
          data: { phone: phone || null },
        });
      }

      // 3. Add the requested role assignments only. Existing designations
      // may predate this account and are never erased by provisioning.
      const existingDesignations = await tx.chapterDesignation.findMany({
        where: { chapterId, memberId: member.id },
        select: { roleDefinitionId: true },
      });
      const existingRoleIds = new Set(existingDesignations.map((designation) => designation.roleDefinitionId));
      const missingRoleIds = roleDefinitionIds.filter((roleId) => !existingRoleIds.has(roleId));

      for (let i = 0; i < missingRoleIds.length; i++) {
        await tx.chapterDesignation.create({
          data: {
            chapterId,
            memberId: member.id,
            roleDefinitionId: missingRoleIds[i],
            order: i,
            isPrimary: existingDesignations.length === 0 && i === 0,
          },
        });
      }

      return user;
    });

    return NextResponse.json(
      {
        data: {
          id: newUser.id,
          email: newUser.email,
          firstName: newUser.firstName,
          lastName: newUser.lastName,
          role: newUser.role,
          status: newUser.status,
          memberId: newUser.memberId,
          allowedPages: newUser.allowedPages,
        },
        tempPassword: finalPassword,
        message: "Leadership Team account created successfully",
      },
      { status: 201 },
    );
  } catch (error) {
    console.error("Error creating LT user:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
