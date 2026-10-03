import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { authorizeChapterAction } from "@/lib/authorization/chapter-action";
import {
  ChapterMemberNotFoundError,
  requireActiveChapterMembers,
} from "@/lib/authorization/member-ownership";
import { prisma } from "@/lib/prisma";

type RouteParams = { params: Promise<{ chapterId: string; memberId: string }> };

export async function DELETE(_request: NextRequest, { params }: RouteParams) {
  try {
    const session = await auth();
    const { chapterId, memberId } = await params;
    const authorization = await authorizeChapterAction(session, chapterId, "seating.edit");
    if (!authorization.ok) return authorization.response;
    if (
      session?.user?.role !== "SUPER_ADMIN" &&
      !(session?.user?.planKeys ?? []).includes("ppt")
    ) {
      return NextResponse.json(
        { error: "This chapter does not have the ppt plan." },
        { status: 403 },
      );
    }

    await prisma.$transaction(async (tx) => {
      await requireActiveChapterMembers(tx, chapterId, [memberId]);
      await tx.seatingPowerTeamMember.delete({
        where: { chapterId_memberId: { chapterId, memberId } },
      });
    });
    return new NextResponse(null, { status: 204 });
  } catch (error) {
    if (error instanceof ChapterMemberNotFoundError) {
      return NextResponse.json({ error: "Member not found" }, { status: 404 });
    }
    if (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      (error as { code: string }).code === "P2025"
    ) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }
    console.error("Error removing power team member:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
