import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { authorizeChapterAction } from "@/lib/authorization/chapter-action";
import { prisma } from "@/lib/prisma";
import { updateMemberSchema } from "@/lib/validations/member";
import { resolveDroppedAtTransition, droppedAtForSoftDelete } from "@/lib/members/drop-tracking";
import { z } from "zod";

type RouteParams = { params: Promise<{ chapterId: string; id: string }> };

// GET /api/chapters/:chapterId/members/:id - Get member details
export async function GET(request: NextRequest, { params }: RouteParams) {
  try {
    const session = await auth();
    const { chapterId, id } = await params;

    const authorization = await authorizeChapterAction(session, chapterId, "member.read");
    if (!authorization.ok) return authorization.response;

    const member = await prisma.member.findFirst({
      where: {
        id,
        chapterId,
      },
      include: {
        monthlyScores: {
          where: { chapterId },
          orderBy: { month: "desc" },
          take: 6,
        },
      },
    });

    if (!member) {
      return NextResponse.json({ error: "Member not found" }, { status: 404 });
    }

    // Enrich monthly scores with TYFCB data for improvement calculations
    if (member.monthlyScores && member.monthlyScores.length > 0) {
      const latestScore = member.monthlyScores[0];

      // Fetch raw activity data for TYFCB value
      const rawData = await prisma.rawActivityData.findFirst({
        where: {
          memberId: id,
          chapterId,
          reportMonth: latestScore.month,
          reportType: "MONTHLY",
        },
        select: {
          tyfcbValue: true,
        },
      });

      // Fetch chapter data for membershipFee and currency
      const chapter = await prisma.chapter.findUnique({
        where: { id: chapterId },
        select: {
          membershipFee: true,
          currency: true,
        },
      });

      // Add TYFCB data to the latest monthly score
      if (chapter) {
        (latestScore as any).tyfcbValue = rawData?.tyfcbValue;
        (latestScore as any).membershipFee = chapter.membershipFee;
        (latestScore as any).currency = chapter.currency;
      }
    }

    const { removedByAdminReason, ...publicMember } = member;
    return NextResponse.json({ data: authorization.actor.capabilities?.includes("chapter.manage")
      ? { ...publicMember, removedByAdminReason } : publicMember });
  } catch (error) {
    console.error("Error fetching member:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}

// PUT /api/chapters/:chapterId/members/:id - Update member
export async function PUT(request: NextRequest, { params }: RouteParams) {
  try {
    const session = await auth();
    const { chapterId, id } = await params;

    const authorization = await authorizeChapterAction(session, chapterId, "chapter.manage");
    if (!authorization.ok) return authorization.response;

    const existingMember = await prisma.member.findFirst({
      where: {
        id,
        chapterId,
      },
    });

    if (!existingMember) {
      return NextResponse.json({ error: "Member not found" }, { status: 404 });
    }

    const body = await request.json();
    const data = updateMemberSchema.parse(body);

    if (existingMember.removedByAdminAt && data.status && data.status !== "INACTIVE") {
      return NextResponse.json(
        { error: "Undo the admin removal before the next BNI fetch can reactivate this member." },
        { status: 409 },
      );
    }

    // If email is being changed, check for uniqueness
    if (data.email && data.email !== existingMember.email) {
      const emailExists = await prisma.member.findUnique({
        where: {
          chapterId_email: {
            chapterId,
            email: data.email,
          },
        },
      });

      if (emailExists) {
        return NextResponse.json(
          { error: "A member with this email already exists in this chapter" },
          { status: 400 }
        );
      }
    }

    if (data.connectedByMemberId !== undefined) {
      if (data.connectedByMemberId === id) {
        return NextResponse.json(
          { error: "A member cannot be connected by themselves" },
          { status: 400 }
        );
      }
      if (data.connectedByMemberId !== null) {
        const referrer = await prisma.member.findFirst({
          where: { id: data.connectedByMemberId, chapterId },
          select: { id: true },
        });
        if (!referrer) {
          return NextResponse.json(
            { error: "Connected-by member not found in this chapter" },
            { status: 400 }
          );
        }
      }
    }

    const droppedAt = resolveDroppedAtTransition({
      currentStatus: existingMember.status,
      nextStatus: data.status,
      currentDroppedAt: existingMember.droppedAt,
    });

    const member = await prisma.member.update({
      where: {
        id,
        ...(data.status && data.status !== "INACTIVE" && { removedByAdminAt: null }),
      },
      data: {
        ...(data.firstName && { firstName: data.firstName }),
        ...(data.lastName && { lastName: data.lastName }),
        ...(data.email && { email: data.email }),
        ...(data.company && { company: data.company }),
        ...(data.category && { category: data.category }),
        ...(data.joinDate && { joinDate: data.joinDate }),
        ...(data.status && { status: data.status }),
        ...(data.bniConnectId !== undefined && { bniConnectId: data.bniConnectId }),
        ...(data.connectedByMemberId !== undefined && {
          connectedByMemberId: data.connectedByMemberId,
        }),
        ...(droppedAt !== undefined && { droppedAt }),
      },
    });

    return NextResponse.json({ data: member });
  } catch (error) {
    if (error && typeof error === "object" && "code" in error && error.code === "P2025") {
      return NextResponse.json({ error: "Member changed. Reload and Undo any admin removal before reactivation." }, { status: 409 });
    }
    if (error instanceof Error && error.name === "ZodError") {
      return NextResponse.json(
        { error: "Validation error", details: error },
        { status: 400 }
      );
    }

    console.error("Error updating member:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}

const adminRemovalSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("remove"), reason: z.string().trim().min(1).max(500) }).strict(),
  z.object({ action: z.literal("undo") }).strict(),
]);

// PATCH /api/chapters/:chapterId/members/:id - Persistent roster override.
export async function PATCH(request: NextRequest, { params }: RouteParams) {
  try {
    const session = await auth();
    const { chapterId, id } = await params;
    const authorization = await authorizeChapterAction(session, chapterId, "chapter.manage");
    if (!authorization.ok) return authorization.response;
    if (!["CHAPTER_ADMIN", "SUPER_ADMIN"].includes(authorization.actor.role) || authorization.actor.chapterId !== chapterId) {
      return NextResponse.json({ error: "Chapter Admin or Super Admin only" }, { status: 403 });
    }

    const existingMember = await prisma.member.findFirst({ where: { id, chapterId } });
    if (!existingMember) return NextResponse.json({ error: "Member not found" }, { status: 404 });

    let body: unknown;
    try { body = await request.json(); }
    catch { return NextResponse.json({ error: "Invalid JSON" }, { status: 400 }); }
    const parsed = adminRemovalSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Provide a removal reason of 1 to 500 characters, or Undo." }, { status: 400 });
    }

    // Preserve droppedAt and waitingForBni. Undo deliberately leaves status
    // inactive so only a subsequent authoritative BNI fetch can reactivate it.
    const updated = await prisma.member.updateMany({
      where: { id, chapterId, ...(parsed.data.action === "remove" ? { removedByAdminAt: null } : {}) },
      data: parsed.data.action === "remove"
        ? { status: "INACTIVE", removedByAdminAt: new Date(), removedByAdminReason: parsed.data.reason }
        : { removedByAdminAt: null, removedByAdminReason: null },
    });
    const member = await prisma.member.findFirst({ where: { id, chapterId } });
    if (!member) return NextResponse.json({ error: "Member not found" }, { status: 404 });
    // There is no member-action audit table. Record the actor in structured
    // application audit logs without putting the private reason into logs.
    if (updated.count > 0) console.info("[MEMBER_ADMIN_REMOVAL]", {
      actorUserId: authorization.actor.userId, chapterId, memberId: id,
      action: parsed.data.action, removedByAdminAt: member.removedByAdminAt, at: new Date().toISOString(),
    });
    return NextResponse.json({ data: member });
  } catch (error) {
    console.error("Error changing admin removal:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

// DELETE /api/chapters/:chapterId/members/:id - Soft delete member
export async function DELETE(request: NextRequest, { params }: RouteParams) {
  try {
    const session = await auth();
    const { chapterId, id } = await params;

    const authorization = await authorizeChapterAction(session, chapterId, "chapter.manage");
    if (!authorization.ok) return authorization.response;

    const existingMember = await prisma.member.findFirst({
      where: {
        id,
        chapterId,
      },
    });

    if (!existingMember) {
      return NextResponse.json({ error: "Member not found" }, { status: 404 });
    }

    // Soft delete - set status to INACTIVE and stamp drop-off date.
    const member = await prisma.member.update({
      where: { id },
      data: {
        status: "INACTIVE",
        droppedAt: droppedAtForSoftDelete(existingMember.droppedAt),
      },
    });

    return NextResponse.json({ data: member });
  } catch (error) {
    console.error("Error deleting member:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
