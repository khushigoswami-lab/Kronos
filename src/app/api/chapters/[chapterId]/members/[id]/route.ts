import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { userMayAccessChapterRoute } from "@/lib/chapter-api-access";
import { prisma } from "@/lib/prisma";
import { updateMemberSchema } from "@/lib/validations/member";
import { resolveDroppedAtTransition, droppedAtForSoftDelete } from "@/lib/members/drop-tracking";

type RouteParams = { params: Promise<{ chapterId: string; id: string }> };

// GET /api/chapters/:chapterId/members/:id - Get member details
export async function GET(request: NextRequest, { params }: RouteParams) {
  try {
    const session = await auth();
    const { chapterId, id } = await params;

    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    // Chapter admin can only access their own chapter
    if (
      session.user.role !== "SUPER_ADMIN" && !(await userMayAccessChapterRoute(session.user, chapterId))
    ) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const member = await prisma.member.findFirst({
      where: {
        id,
        chapterId,
      },
      include: {
        monthlyScores: {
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

    return NextResponse.json({ data: member });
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

    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    // Chapter admin can only update their own chapter's members
    if (
      session.user.role !== "SUPER_ADMIN" && !(await userMayAccessChapterRoute(session.user, chapterId))
    ) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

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
      where: { id },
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

// DELETE /api/chapters/:chapterId/members/:id - Soft delete member
export async function DELETE(request: NextRequest, { params }: RouteParams) {
  try {
    const session = await auth();
    const { chapterId, id } = await params;

    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    // Chapter admin can only delete their own chapter's members
    if (
      session.user.role !== "SUPER_ADMIN" && !(await userMayAccessChapterRoute(session.user, chapterId))
    ) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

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
