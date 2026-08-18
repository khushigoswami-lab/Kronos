import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { resolvePresidentAccess } from "@/lib/president/authorization";
import {
  aggregatePostMeetingReport,
  extractMeetingActivity,
} from "@/lib/reports/post-meeting-report";
import type { PostMeetingAttendanceStatus } from "@/lib/reports/post-meeting-report";

type RouteParams = { params: Promise<{ chapterId: string }> };

function parseMeetingDate(value: string): Date {
  const d = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(d.getTime())) throw new Error("Invalid date");
  return d;
}

// GET /api/chapters/[chapterId]/meetings/reports?meetingDate=YYYY-MM-DD
export async function GET(request: NextRequest, { params }: RouteParams) {
  try {
    const session = await auth();
    const { chapterId } = await params;

    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const access = await resolvePresidentAccess(chapterId, session.user);
    if (!access.canView) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const meetingDateParam = new URL(request.url).searchParams.get("meetingDate");
    if (!meetingDateParam || !/^\d{4}-\d{2}-\d{2}$/.test(meetingDateParam)) {
      return NextResponse.json(
        { error: "meetingDate is required (YYYY-MM-DD)" },
        { status: 400 },
      );
    }

    const meetingDate = parseMeetingDate(meetingDateParam);
    const reportMonth = meetingDateParam.slice(0, 7);

    const [members, attendanceRecords, activityRows, completion] = await Promise.all([
      prisma.member.findMany({
        where: { chapterId, status: "ACTIVE" },
        select: { id: true, firstName: true, lastName: true, company: true },
        orderBy: [{ firstName: "asc" }, { lastName: "asc" }],
      }),
      prisma.attendanceRecord.findMany({
        where: { chapterId, meetingDate },
        select: { memberId: true, status: true },
      }),
      prisma.rawActivityData.findMany({
        where: {
          chapterId,
          reportMonth,
          reportType: { in: ["MONTHLY", "CURRENT_MONTH"] },
        },
        select: {
          memberId: true,
          reportType: true,
          oneToOnes: true,
          referralsGiven: true,
          referralsReceived: true,
          visitorsInvited: true,
          tyfcbValue: true,
          rawRowData: true,
        },
      }),
      prisma.meetingCompletion.findUnique({
        where: {
          chapterId_meetingDate: { chapterId, meetingDate },
        },
        select: {
          id: true,
          completedBy: true,
          completedAt: true,
          reportGeneratedAt: true,
        },
      }),
    ]);

    const statusByMember = new Map(
      attendanceRecords.map((r) => [r.memberId, r.status as PostMeetingAttendanceStatus]),
    );

    const activityByMember = new Map<string, typeof activityRows>();
    for (const row of activityRows) {
      const existing = activityByMember.get(row.memberId) ?? [];
      existing.push(row);
      activityByMember.set(row.memberId, existing);
    }

    const memberInputs = members.map((m) => {
      const recordStatus = statusByMember.get(m.id);
      const attendanceStatus: PostMeetingAttendanceStatus =
        recordStatus === "ABSENT" || recordStatus === "SUB" ? recordStatus : "PRESENT";

      const memberActivityRows = activityByMember.get(m.id) ?? [];
      const activity = extractMeetingActivity(
        meetingDateParam,
        memberActivityRows.map((row) => ({
          reportType: row.reportType as "MONTHLY" | "CURRENT_MONTH",
          oneToOnes: row.oneToOnes,
          referralsGiven: row.referralsGiven,
          referralsReceived: row.referralsReceived,
          visitorsInvited: row.visitorsInvited,
          tyfcbValue: Number(row.tyfcbValue),
          rawRowData: row.rawRowData,
        })),
      );

      return {
        memberId: m.id,
        name: `${m.firstName} ${m.lastName}`.trim(),
        company: m.company,
        attendanceStatus,
        activity,
      };
    });

    const report = aggregatePostMeetingReport(meetingDateParam, memberInputs);

    return NextResponse.json({
      report,
      completion: completion
        ? {
            id: completion.id,
            completedBy: completion.completedBy,
            completedAt: completion.completedAt.toISOString(),
            reportGeneratedAt: completion.reportGeneratedAt?.toISOString() ?? null,
          }
        : null,
      canManage: access.canManage,
    });
  } catch (error) {
    console.error("Error fetching post-meeting report:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
