import { NextRequest, NextResponse } from "next/server";
import type { Session } from "next-auth";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { authorizeChapterAction } from "@/lib/authorization/chapter-action";
import {
  ChapterMemberNotFoundError,
  requireActiveChapterMembers,
} from "@/lib/authorization/member-ownership";
import { prisma } from "@/lib/prisma";

type RouteParams = { params: Promise<{ chapterId: string }> };

const addMemberSchema = z.object({
  memberId: z.string().uuid(),
});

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

    const members = await prisma.seatingPowerTeamMember.findMany({
      where: { chapterId },
      include: {
        member: { select: { id: true, firstName: true, lastName: true } },
      },
      orderBy: { createdAt: "asc" },
    });

    return NextResponse.json({ data: members });
  } catch (error) {
    console.error("Error fetching power team members:", error);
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
    const { memberId } = addMemberSchema.parse(body);
    const entry = await prisma.$transaction(async (tx) => {
      await requireActiveChapterMembers(tx, chapterId, [memberId]);
      return tx.seatingPowerTeamMember.create({
        data: { chapterId, memberId },
        include: {
          member: { select: { id: true, firstName: true, lastName: true } },
        },
      });
    });

    return NextResponse.json({ data: entry }, { status: 201 });
  } catch (error) {
    if (error instanceof ChapterMemberNotFoundError) {
      return NextResponse.json({ error: "Member not found" }, { status: 404 });
    }
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { error: "Validation error", details: error.flatten() },
        { status: 400 },
      );
    }
    if (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      (error as { code: string }).code === "P2002"
    ) {
      return NextResponse.json(
        { error: "Member is already in the power team" },
        { status: 409 },
      );
    }
    console.error("Error adding power team member:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
