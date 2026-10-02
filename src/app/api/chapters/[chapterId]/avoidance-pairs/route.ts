import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import type { Session } from "next-auth";
import { auth } from "@/lib/auth";
import { authorizeChapterAction } from "@/lib/authorization/chapter-action";
import {
  ChapterMemberNotFoundError,
  requireActiveChapterMembers,
} from "@/lib/authorization/member-ownership";
import { prisma } from "@/lib/prisma";
import { normalizePairIds } from "@/lib/seating/normalize-pair";

export { normalizePairIds };

type RouteParams = { params: Promise<{ chapterId: string }> };

function requiresPptPlan(session: Session | null): NextResponse | null {
  if (
    session?.user?.role !== "SUPER_ADMIN" &&
    !(session?.user?.planKeys ?? []).includes("ppt")
  ) {
    return NextResponse.json(
      { error: "This chapter does not have the ppt plan." },
      { status: 403 },
    );
  }
  return null;
}

export async function GET(_request: NextRequest, { params }: RouteParams) {
  try {
    const session = await auth();
    const { chapterId } = await params;
    const authorization = await authorizeChapterAction(session, chapterId, "seating.edit");
    if (!authorization.ok) return authorization.response;
    const planDenied = requiresPptPlan(session);
    if (planDenied) return planDenied;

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
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

export async function POST(request: NextRequest, { params }: RouteParams) {
  try {
    const session = await auth();
    const { chapterId } = await params;
    const authorization = await authorizeChapterAction(session, chapterId, "seating.edit");
    if (!authorization.ok) return authorization.response;
    const planDenied = requiresPptPlan(session);
    if (planDenied) return planDenied;

    const body = await request.json();
    const { memberAId: rawA, memberBId: rawB, reason } = body as {
      memberAId?: string;
      memberBId?: string;
      reason?: string;
    };
    if (!rawA || typeof rawA !== "string") {
      return NextResponse.json({ error: "memberAId is required" }, { status: 400 });
    }
    if (!rawB || typeof rawB !== "string") {
      return NextResponse.json({ error: "memberBId is required" }, { status: 400 });
    }
    if (rawA === rawB) {
      return NextResponse.json(
        { error: "memberAId and memberBId must be different members" },
        { status: 400 },
      );
    }
    const { memberAId, memberBId } = normalizePairIds(rawA, rawB);

    try {
      const pair = await prisma.$transaction(async (tx) => {
        await requireActiveChapterMembers(tx, chapterId, [memberAId, memberBId]);
        return tx.seatingAvoidancePair.create({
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
      });
      return NextResponse.json({ data: pair }, { status: 201 });
    } catch (error) {
      if (error instanceof ChapterMemberNotFoundError) {
        return NextResponse.json({ error: "Member not found" }, { status: 404 });
      }
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === "P2002"
      ) {
        return NextResponse.json(
          { error: "Avoidance pair already exists for this chapter" },
          { status: 409 },
        );
      }
      throw error;
    }
  } catch (error) {
    console.error("Error creating avoidance pair:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
