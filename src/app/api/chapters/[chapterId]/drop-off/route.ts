import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { userMayAccessChapterRoute } from "@/lib/chapter-api-access";
import { prisma } from "@/lib/prisma";

type RouteParams = { params: Promise<{ chapterId: string }> };

// GET /api/chapters/[chapterId]/drop-off
//
// Data Drop-Off Tracking (VP Validation System → Data Monitoring Dashboard):
// membership churn stats for a chapter — how many members joined vs how many
// dropped (status INACTIVE = left BNI; ON_LEAVE is NOT a drop) plus the
// "who connected them" follow-up record. Pure read of existing member rows;
// droppedAt/connectedByMemberId are maintained by the member update routes
// and the BNI roster sync.
export async function GET(_request: NextRequest, { params }: RouteParams) {
  try {
    const session = await auth();
    const { chapterId } = await params;

    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    if (
      session.user.role !== "SUPER_ADMIN" && !(await userMayAccessChapterRoute(session.user, chapterId))
    ) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const chapter = await prisma.chapter.findUnique({
      where: { id: chapterId },
      select: { id: true },
    });
    if (!chapter) {
      return NextResponse.json({ error: "Chapter not found" }, { status: 404 });
    }

    const members = await prisma.member.findMany({
      where: { chapterId },
      select: {
        id: true,
        firstName: true,
        lastName: true,
        company: true,
        status: true,
        joinDate: true,
        droppedAt: true,
        connectedByMemberId: true,
      },
    });

    const nameById = new Map(members.map((m) => [m.id, `${m.firstName} ${m.lastName}`.trim()]));

    const summary = {
      active: members.filter((m) => m.status === "ACTIVE").length,
      onLeave: members.filter((m) => m.status === "ON_LEAVE").length,
      joinedTotal: members.length,
      droppedTotal: members.filter((m) => m.droppedAt !== null).length,
      netTotal: members.length - members.filter((m) => m.droppedAt !== null).length,
    };

    // Rolling 12-month view: joined (by joinDate) vs dropped (by droppedAt).
    const monthKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
    const byMonth: Array<{ month: string; joined: number; dropped: number }> = [];
    const now = new Date();
    for (let i = 11; i >= 0; i--) {
      const anchor = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const key = monthKey(anchor);
      byMonth.push({
        month: key,
        joined: members.filter((m) => monthKey(new Date(m.joinDate)) === key).length,
        dropped: members.filter(
          (m) => m.droppedAt !== null && monthKey(new Date(m.droppedAt!)) === key,
        ).length,
      });
    }

    const droppedMembers = members
      .filter((m) => m.droppedAt !== null)
      .sort((a, b) => new Date(b.droppedAt!).getTime() - new Date(a.droppedAt!).getTime())
      .map((m) => ({
        id: m.id,
        name: nameById.get(m.id) ?? "",
        company: m.company,
        status: m.status,
        droppedAt: m.droppedAt,
        connectedById: m.connectedByMemberId,
        connectedByName: m.connectedByMemberId
          ? (nameById.get(m.connectedByMemberId) ?? null)
          : null,
      }));

    const recentJoined = [...members]
      .sort((a, b) => new Date(b.joinDate).getTime() - new Date(a.joinDate).getTime())
      .slice(0, 20)
      .map((m) => ({
        id: m.id,
        name: nameById.get(m.id) ?? "",
        company: m.company,
        status: m.status,
        joinDate: m.joinDate,
        droppedAt: m.droppedAt,
        connectedById: m.connectedByMemberId,
        connectedByName: m.connectedByMemberId
          ? (nameById.get(m.connectedByMemberId) ?? null)
          : null,
      }));

    // Options for the "connected by" selector: active members only.
    const activeMembers = members
      .filter((m) => m.status === "ACTIVE")
      .sort((a, b) =>
        (nameById.get(a.id) ?? "").localeCompare(nameById.get(b.id) ?? ""),
      )
      .map((m) => ({ id: m.id, name: nameById.get(m.id) ?? "" }));

    return NextResponse.json({
      summary,
      byMonth,
      droppedMembers,
      recentJoined,
      activeMembers,
    });
  } catch (error) {
    console.error("Error fetching drop-off data:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 },
    );
  }
}
