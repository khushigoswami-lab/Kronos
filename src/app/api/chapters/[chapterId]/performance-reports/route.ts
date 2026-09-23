import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { userMayAccessChapterRoute } from "@/lib/chapter-api-access";
import { prisma } from "@/lib/prisma";
import { aggregatePerformanceReport, orderMembersBySeating } from "@/lib/reports/performance-report";
import { loadPublishedSeatingMembers } from "@/lib/ppt/seating-members";
import { getCurrentPeriodMonth } from "@/lib/utils/current-period";

type RouteParams = { params: Promise<{ chapterId: string }> };

// GET /api/chapters/[chapterId]/performance-reports?month=YYYY-MM
export async function GET(request: NextRequest, { params }: RouteParams) {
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
      select: { id: true, meetingDay: true, timezone: true, slipCutoffTimeOfDay: true },
    });
    if (!chapter) {
      return NextResponse.json({ error: "Chapter not found" }, { status: 404 });
    }

    const { searchParams } = new URL(request.url);
    const month =
      searchParams.get("month") ??
      getCurrentPeriodMonth(
        new Date(),
        chapter.meetingDay,
        chapter.timezone,
        chapter.slipCutoffTimeOfDay,
      );

    if (!/^\d{4}-\d{2}$/.test(month)) {
      return NextResponse.json({ error: "Invalid month format" }, { status: 400 });
    }

    const activityRows = await prisma.rawActivityData.findMany({
      where: { chapterId, reportMonth: month },
      select: {
        memberId: true,
        oneToOnes: true,
        referralsGiven: true,
        referralsReceived: true,
        visitorsInvited: true,
        tyfcbValue: true,
        attendanceRate: true,
        attendanceCount: true,
        totalMeetings: true,
        member: {
          select: { firstName: true, lastName: true, company: true },
        },
      },
    });

    const rows = activityRows.map((r) => ({
      memberId: r.memberId,
      memberName: `${r.member.firstName} ${r.member.lastName}`.trim(),
      company: r.member.company,
      oneToOnes: r.oneToOnes,
      referralsGiven: r.referralsGiven,
      referralsReceived: r.referralsReceived,
      visitorsInvited: r.visitorsInvited,
      tyfcbValue: Number(r.tyfcbValue),
      attendanceRate: Number(r.attendanceRate),
      attendanceCount: r.attendanceCount,
      totalMeetings: r.totalMeetings,
    }));

    const report = aggregatePerformanceReport(month, rows);
    const order = searchParams.get("order");
    if (order === "seating") {
      const seated = await loadPublishedSeatingMembers(chapterId);
      const seatingIds = seated?.map((m) => m.id).filter((id): id is string => Boolean(id)) ?? [];
      report.members = orderMembersBySeating(report.members, seatingIds);
    }

    return NextResponse.json(report);
  } catch (error) {
    console.error("Error fetching performance report:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
