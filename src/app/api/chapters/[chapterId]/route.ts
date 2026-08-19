import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { updateChapterSchema } from "@/lib/validations/chapter";
import { Prisma } from "@prisma/client";
import { recalculateAllScores } from "@/lib/scoring/calculator";

type RouteParams = { params: Promise<{ chapterId: string }> };

// GET /api/chapters/:chapterId - Get chapter details
export async function GET(request: NextRequest, { params }: RouteParams) {
  try {
    const session = await auth();
    const { chapterId } = await params;

    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    // Super admin can access any chapter, chapter admin only their own
    if (
      session.user.role !== "SUPER_ADMIN" &&
      session.user.chapterId !== chapterId
    ) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const chapter = await prisma.chapter.findUnique({
      where: { id: chapterId },
      include: {
        _count: {
          select: {
            members: true,
            users: true,
          },
        },
        users: {
          select: {
            id: true,
            email: true,
            firstName: true,
            lastName: true,
            role: true,
            status: true,
            lastLoginAt: true,
          },
        },
      },
    });

    if (!chapter) {
      return NextResponse.json({ error: "Chapter not found" }, { status: 404 });
    }

    return NextResponse.json({ data: chapter });
  } catch (error) {
    console.error("Error fetching chapter:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}

// PUT /api/chapters/:chapterId - Update chapter
export async function PUT(request: NextRequest, { params }: RouteParams) {
  try {
    const session = await auth();
    const { chapterId } = await params;

    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const isSuperAdmin = session.user.role === "SUPER_ADMIN";
    const isOwnChapterAdmin =
      session.user.role === "CHAPTER_ADMIN" &&
      session.user.chapterId === chapterId;

    if (!isSuperAdmin && !isOwnChapterAdmin) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const body = await request.json();
    const bodyKeys =
      body && typeof body === "object" && !Array.isArray(body)
        ? Object.keys(body)
        : [];

    if (
      isOwnChapterAdmin &&
      bodyKeys.some((key) => key !== "meetingDay" && key !== "tagline")
    ) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const existingChapter = await prisma.chapter.findUnique({
      where: { id: chapterId },
    });

    if (!existingChapter) {
      return NextResponse.json({ error: "Chapter not found" }, { status: 404 });
    }

    const data = updateChapterSchema.parse(body);

    const oldFee = Number(existingChapter.membershipFee);

    const chapter = await prisma.chapter.update({
      where: { id: chapterId },
      data: isOwnChapterAdmin
        ? {
            ...(data.meetingDay && { meetingDay: data.meetingDay }),
            ...(data.tagline !== undefined && { tagline: data.tagline }),
          }
        : {
            ...(data.name && { name: data.name }),
            ...(data.membershipFee !== undefined && { membershipFee: data.membershipFee }),
            ...(data.currency && { currency: data.currency }),
            ...(data.timezone && { timezone: data.timezone }),
            ...(data.meetingDay && { meetingDay: data.meetingDay }),
            ...(data.status && { status: data.status }),
            ...(data.settings && { settings: data.settings as Prisma.InputJsonValue }),
            ...(data.tagline !== undefined && { tagline: data.tagline }),
          },
      include: {
        _count: {
          select: {
            members: true,
            users: true,
          },
        },
      },
    });

    // If membershipFee changed, recalculate all scores (TYFCB ratio uses fee
    // as denominator). Fire-and-forget; the calculator skips csv-import rows
    // so frozen BNI-published values aren't disturbed.
    if (
      data.membershipFee !== undefined &&
      Number(data.membershipFee) !== oldFee
    ) {
      recalculateAllScores(chapterId).catch((err) =>
        console.error("Score recalculation failed after fee change:", err)
      );
    }

    return NextResponse.json({ data: chapter });
  } catch (error) {
    if (error instanceof Error && error.name === "ZodError") {
      return NextResponse.json(
        { error: "Validation error", details: error },
        { status: 400 }
      );
    }

    console.error("Error updating chapter:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}

// DELETE /api/chapters/:chapterId - Soft delete chapter (set to INACTIVE)
export async function DELETE(request: NextRequest, { params }: RouteParams) {
  try {
    const session = await auth();
    const { chapterId } = await params;

    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    // Only super admin can delete chapters
    if (session.user.role !== "SUPER_ADMIN") {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const existingChapter = await prisma.chapter.findUnique({
      where: { id: chapterId },
    });

    if (!existingChapter) {
      return NextResponse.json({ error: "Chapter not found" }, { status: 404 });
    }

    // Soft delete - set status to INACTIVE
    const chapter = await prisma.chapter.update({
      where: { id: chapterId },
      data: { status: "INACTIVE" },
    });

    return NextResponse.json({ data: chapter });
  } catch (error) {
    console.error("Error deleting chapter:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
