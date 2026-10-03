import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { authorizeChapterAction } from "@/lib/authorization/chapter-action";
import { prisma } from "@/lib/prisma";
import { parseCalendarDate } from "@/lib/dates/calendar-date";
import {
  aggregatePostMeetingReport,
  extractMeetingActivity,
} from "@/lib/reports/post-meeting-report";
import type {
  PostMeetingAttendanceStatus,
  PostMeetingReport,
} from "@/lib/reports/post-meeting-report";
import { computeFormMonitoring } from "@/lib/vp/form-monitoring";

type RouteParams = { params: Promise<{ chapterId: string }> };
type ReportAudience = "president" | "vp" | "lt" | "member";

function parseAudience(value: string | null): ReportAudience {
  return value === "vp" || value === "lt" || value === "member"
    ? value
    : "president";
}

function shapeReportForAudience(
  report: PostMeetingReport,
  audience: ReportAudience,
  currentMemberId: string | null,
): PostMeetingReport {
  if (audience === "vp") {
    return {
      summary: report.summary,
      members: report.members,
      extras: {
        missingDataAlerts: report.extras.missingDataAlerts,
      },
    };
  }

  if (audience === "lt") {
    return {
      summary: report.summary,
      members: [],
      extras: {
        roleCompletion: report.extras.roleCompletion,
        highlights: report.extras.highlights,
      },
    };
  }

  if (audience === "member") {
    if (!currentMemberId) {
      return {
        summary: report.summary,
        members: [],
        extras: {},
      };
    }

    return {
      summary: report.summary,
      members: report.members.filter((m) => m.memberId === currentMemberId),
      extras: {
        highlights: report.extras.highlights,
      },
    };
  }

  return report;
}

function getRoleCompletion(
  rows: Array<{ isCompleted: boolean; _count: { _all: number } }>,
) {
  return rows.reduce(
    (acc, row) => {
      const count = row._count._all;
      acc.total += count;
      if (row.isCompleted) acc.completed += count;
      else acc.open += count;
      return acc;
    },
    { completed: 0, open: 0, total: 0 },
  );
}

// GET /api/chapters/[chapterId]/meetings/reports?meetingDate=YYYY-MM-DD
export async function GET(request: NextRequest, { params }: RouteParams) {
  try {
    const session = await auth();
    const { chapterId } = await params;
    const authorization = await authorizeChapterAction(session, chapterId, "meeting.report.read");
    if (!authorization.ok) return authorization.response;

    const searchParams = new URL(request.url).searchParams;
    const meetingDateParam = searchParams.get("meetingDate");
    const requestedAudience = parseAudience(searchParams.get("audience"));
    // A linked plain member has a live report-read grant only for their own
    // row. Do not let a caller-selected audience widen that result.
    const audience = authorization.actor.reportCanManage ? requestedAudience : "member";
    if (!meetingDateParam || !/^\d{4}-\d{2}-\d{2}$/.test(meetingDateParam)) {
      return NextResponse.json(
        { error: "meetingDate is required (YYYY-MM-DD)" },
        { status: 400 },
      );
    }

    const meetingDate = parseCalendarDate(meetingDateParam);
    if (!meetingDate) {
      return NextResponse.json({ error: "Invalid meetingDate (YYYY-MM-DD)" }, { status: 400 });
    }
    const reportMonth = meetingDateParam.slice(0, 7);

    const [members, attendanceRecords, activityRows, completion, todoCounts] = await Promise.all([
      prisma.member.findMany({
        where: { chapterId, status: "ACTIVE" },
        select: {
          id: true,
          firstName: true,
          lastName: true,
          company: true,
          profile: {
            select: {
              profileToken: true,
              displayFirstName: true,
              displayLastName: true,
              companyName: true,
              presentingCategory: true,
            },
          },
          profileSubmissions: {
            orderBy: { submittedAt: "desc" },
            take: 1,
            select: { status: true },
          },
        },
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
      prisma.presidentTodo.groupBy({
        by: ["isCompleted"],
        where: { chapterId },
        _count: { _all: true },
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

    const missingDataAlerts = computeFormMonitoring(
      members.map((m) => ({
        memberId: m.id,
        memberName: `${m.firstName} ${m.lastName}`.trim(),
        company: m.company,
        bniFirstName: m.firstName,
        bniLastName: m.lastName,
        hasProfileLink: !!m.profile?.profileToken,
        displayFirstName: m.profile?.displayFirstName ?? null,
        displayLastName: m.profile?.displayLastName ?? null,
        companyName: m.profile?.companyName ?? null,
        presentingCategory: m.profile?.presentingCategory ?? null,
        latestSubmissionStatus: m.profileSubmissions[0]?.status ?? null,
      })),
    ).missingDataMembers;

    const report = aggregatePostMeetingReport(meetingDateParam, memberInputs, {
      roleCompletion: getRoleCompletion(todoCounts),
      missingDataAlerts,
    });
    const shapedReport = shapeReportForAudience(
      report,
      audience,
      authorization.actor.memberId,
    );

    return NextResponse.json({
      report: shapedReport,
      completion: completion
        ? {
            id: completion.id,
            completedBy: completion.completedBy,
            completedAt: completion.completedAt.toISOString(),
            reportGeneratedAt: completion.reportGeneratedAt?.toISOString() ?? null,
          }
        : null,
      canManage: authorization.actor.reportCanManage ?? false,
      canViewRoleHolders: authorization.actor.reportCanViewRoleHolders ?? false,
    });
  } catch (error) {
    console.error("Error fetching post-meeting report:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
