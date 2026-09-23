import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { userMayAccessChapterRoute } from "@/lib/chapter-api-access";
import { prisma } from "@/lib/prisma";
import { computeFormMonitoring, type MemberProfileRow } from "@/lib/vp/form-monitoring";

type RouteParams = { params: Promise<{ chapterId: string }> };

// GET /api/chapters/[chapterId]/form-monitoring
//
// VP Validation System → Data Monitoring Dashboard metrics.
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
      where: { chapterId, status: { in: ["ACTIVE", "ON_LEAVE"] } },
      select: {
        id: true,
        firstName: true,
        lastName: true,
        company: true,
        profile: {
          select: {
            displayFirstName: true,
            displayLastName: true,
            companyName: true,
            presentingCategory: true,
            submissions: {
              orderBy: { submittedAt: "desc" },
              take: 1,
              select: { status: true },
            },
          },
        },
      },
    });

    const rows: MemberProfileRow[] = members.map((m) => ({
      memberId: m.id,
      memberName: `${m.firstName} ${m.lastName}`.trim(),
      company: m.company,
      bniFirstName: m.firstName,
      bniLastName: m.lastName,
      hasProfileLink: m.profile !== null,
      displayFirstName: m.profile?.displayFirstName ?? null,
      displayLastName: m.profile?.displayLastName ?? null,
      companyName: m.profile?.companyName ?? null,
      presentingCategory: m.profile?.presentingCategory ?? null,
      latestSubmissionStatus: m.profile?.submissions[0]?.status ?? null,
    }));

    const { metrics, missingDataMembers, nameMismatchMembers } =
      computeFormMonitoring(rows);

    return NextResponse.json({
      metrics,
      missingDataMembers,
      nameMismatchMembers,
    });
  } catch (error) {
    console.error("Error fetching form monitoring:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
