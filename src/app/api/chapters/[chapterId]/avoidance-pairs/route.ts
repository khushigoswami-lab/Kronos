import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { userMayAccessChapterRoute } from "@/lib/chapter-api-access";
import { prisma } from "@/lib/prisma";
import { Prisma } from "@prisma/client";
import { normalizePairIds } from "@/lib/seating/normalize-pair";

// Re-export for consumers that import directly from this route (e.g. sibling modules)
export { normalizePairIds };

type RouteParams = { params: Promise<{ chapterId: string }> };

// ─── GET /api/chapters/:chapterId/avoidance-pairs ─────────────────────────────
export async function GET(_request: NextRequest, { params }: RouteParams) {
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

    if (
      session.user.role !== "SUPER_ADMIN" && !(await userMayAccessChapterRoute(session.user, chapterId))
    ) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const chapter = await prisma.chapter.findUnique({ where: { id: chapterId } });
    if (!chapter) {
      return NextResponse.json({ error: "Chapter not found" }, { status: 404 });
    }

    const pairs = await prisma.seatingAvoidancePair.findMany({
      where: { chapterId },
      include: {
        memberA: { select: { id: true, firstName: true, lastName: true } },
        memberB: { select: { id: true, firstName: true, lastName: true } },
      },
      orderBy: { createdAt: "asc" },
    });

    return NextResponse.json({ data: pairs });
  } catch (error) {
    console.error("Error fetching avoidance pairs:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 },
    );
  }
}

// ─── POST /api/chapters/:chapterId/avoidance-pairs ───────────────────────────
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

    if (
      session.user.role !== "SUPER_ADMIN" && !(await userMayAccessChapterRoute(session.user, chapterId))
    ) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const chapter = await prisma.chapter.findUnique({ where: { id: chapterId } });
    if (!chapter) {
      return NextResponse.json({ error: "Chapter not found" }, { status: 404 });
    }

    const body = await request.json();
    const { memberAId: rawA, memberBId: rawB, reason } = body as {
      memberAId?: string;
      memberBId?: string;
      reason?: string;
    };

    if (!rawA || typeof rawA !== "string") {
      return NextResponse.json(
        { error: "memberAId is required" },
        { status: 400 },
      );
    }
    if (!rawB || typeof rawB !== "string") {
      return NextResponse.json(
        { error: "memberBId is required" },
        { status: 400 },
      );
    }
    if (rawA === rawB) {
      return NextResponse.json(
        { error: "memberAId and memberBId must be different members" },
        { status: 400 },
      );
    }

    const { memberAId, memberBId } = normalizePairIds(rawA, rawB);

    try {
      const pair = await prisma.seatingAvoidancePair.create({
        data: {
          chapterId,
          memberAId,
          memberBId,
          ...(reason !== undefined && { reason }),
        },
        include: {
          memberA: { select: { id: true, firstName: true, lastName: true } },
          memberB: { select: { id: true, firstName: true, lastName: true } },
        },
      });

      return NextResponse.json({ data: pair }, { status: 201 });
    } catch (err) {
      if (
        err instanceof Prisma.PrismaClientKnownRequestError &&
        err.code === "P2002"
      ) {
        return NextResponse.json(
          { error: "Avoidance pair already exists for this chapter" },
          { status: 409 },
        );
      }
      throw err;
    }
  } catch (error) {
    console.error("Error creating avoidance pair:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 },
    );
  }
}
