import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { userMayAccessChapterRoute } from "@/lib/chapter-api-access";
import { prisma } from "@/lib/prisma";
import { z } from "zod";

type RouteParams = { params: Promise<{ chapterId: string; id: string }> };

// GET /api/chapters/[chapterId]/members/[id]/connections
export async function GET(_request: NextRequest, { params }: RouteParams) {
  try {
    const session = await auth();
    const { chapterId, id: memberId } = await params;

    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    if (
      session.user.role !== "SUPER_ADMIN" && !(await userMayAccessChapterRoute(session.user, chapterId))
    ) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const member = await prisma.member.findFirst({
      where: { id: memberId, chapterId },
      select: { id: true },
    });
    if (!member) {
      return NextResponse.json({ error: "Member not found" }, { status: 404 });
    }

    const connections = await prisma.memberConnection.findMany({
      where: { fromMemberId: memberId },
      select: {
        toMemberId: true,
        toMember: {
          select: { id: true, firstName: true, lastName: true, company: true },
        },
      },
    });

    const options = await prisma.member.findMany({
      where: { chapterId, status: "ACTIVE", id: { not: memberId } },
      select: { id: true, firstName: true, lastName: true, company: true },
      orderBy: [{ firstName: "asc" }, { lastName: "asc" }],
    });

    return NextResponse.json({
      connectedMemberIds: connections.map((c) => c.toMemberId),
      connections: connections.map((c) => ({
        id: c.toMember.id,
        name: `${c.toMember.firstName} ${c.toMember.lastName}`.trim(),
        company: c.toMember.company,
      })),
      options: options.map((m) => ({
        id: m.id,
        name: `${m.firstName} ${m.lastName}`.trim(),
        company: m.company,
      })),
    });
  } catch (error) {
    console.error("Error fetching connections:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

const updateSchema = z.object({
  connectedMemberIds: z.array(z.string().uuid()),
});

// PUT /api/chapters/[chapterId]/members/[id]/connections
export async function PUT(request: NextRequest, { params }: RouteParams) {
  try {
    const session = await auth();
    const { chapterId, id: memberId } = await params;

    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    if (
      session.user.role !== "SUPER_ADMIN" && !(await userMayAccessChapterRoute(session.user, chapterId))
    ) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const body = await request.json().catch(() => null);
    const parsed = updateSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Validation failed", details: parsed.error.flatten() },
        { status: 400 },
      );
    }

    const member = await prisma.member.findFirst({
      where: { id: memberId, chapterId },
      select: { id: true },
    });
    if (!member) {
      return NextResponse.json({ error: "Member not found" }, { status: 404 });
    }

    const targetIds = [...new Set(parsed.data.connectedMemberIds.filter((tid) => tid !== memberId))];

    const validCount = await prisma.member.count({
      where: { chapterId, status: "ACTIVE", id: { in: targetIds } },
    });
    if (validCount !== targetIds.length) {
      return NextResponse.json({ error: "Invalid connection targets" }, { status: 400 });
    }

    await prisma.$transaction(async (tx) => {
      await tx.memberConnection.deleteMany({ where: { fromMemberId: memberId } });
      if (targetIds.length > 0) {
        await tx.memberConnection.createMany({
          data: targetIds.map((toMemberId) => ({ fromMemberId: memberId, toMemberId })),
        });
      }
    });

    return NextResponse.json({ ok: true, connectedMemberIds: targetIds });
  } catch (error) {
    console.error("Error updating connections:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
