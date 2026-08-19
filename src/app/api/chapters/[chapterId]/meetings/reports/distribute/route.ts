import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { sendPostMeetingReportEmail } from "@/lib/email";
import { resolvePresidentAccess } from "@/lib/president/authorization";
import {
  aggregatePostMeetingReport,
  extractMeetingActivity,
} from "@/lib/reports/post-meeting-report";
import type { PostMeetingAttendanceStatus } from "@/lib/reports/post-meeting-report";
import { completeMeetingSchema } from "@/lib/validations/post-meeting";
import { computeFormMonitoring } from "@/lib/vp/form-monitoring";

type RouteParams = { params: Promise<{ chapterId: string }> };

function parseMeetingDate(value: string): Date {
  const d = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(d.getTime())) throw new Error("Invalid date");
  return d;
}

function uniqueEmails(
  users: Array<{
    email: string | null;
    status?: string | null;
  }>,
): string[] {
  const emails = new Set<string>();
  for (const user of users) {
    if (user.status && user.status !== "ACTIVE") continue;
    if (!user.email) continue;
    emails.add(user.email);
  }
  return Array.from(emails);
}

// POST /api/chapters/[chapterId]/meetings/reports/distribute
export async function POST(request: NextRequest, { params }: RouteParams) {
  try {
    const session = await auth();
    const { chapterId } = await params;

    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const access = await resolvePresidentAccess(chapterId, session.user);
    if (!access.canManage) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const body = await request.json().catch(() => null);
    const parsed = completeMeetingSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Validation failed", details: parsed.error.flatten() },
        { status: 400 },
      );
    }

    const meetingDate = parseMeetingDate(parsed.data.meetingDate);
    const reportMonth = parsed.data.meetingDate.slice(0, 7);

    const [chapter, members, attendanceRecords, activityRows, completion, todoCounts] =
      await Promise.all([
        prisma.chapter.findUnique({
          where: { id: chapterId },
          select: {
            id: true,
            name: true,
            users: {
              select: {
                email: true,
                status: true,
              },
            },
          },
        }),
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

    if (!chapter) {
      return NextResponse.json({ error: "Chapter not found" }, { status: 404 });
    }

    const recipients = uniqueEmails(chapter.users);
    if (recipients.length === 0) {
      return NextResponse.json(
        { error: "No chapter admin recipients found" },
        { status: 400 },
      );
    }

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
        parsed.data.meetingDate,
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

    const roleCompletion = todoCounts.reduce(
      (acc, row) => {
        const count = row._count._all;
        acc.total += count;
        if (row.isCompleted) acc.completed += count;
        else acc.open += count;
        return acc;
      },
      { completed: 0, open: 0, total: 0 },
    );

    const report = aggregatePostMeetingReport(parsed.data.meetingDate, memberInputs, {
      roleCompletion,
      missingDataAlerts,
    });

    await sendPostMeetingReportEmail({
      to: recipients,
      chapterName: chapter.name,
      meetingDate: parsed.data.meetingDate,
      report,
    });

    const reportGeneratedAt = new Date();
    if (completion) {
      await prisma.meetingCompletion.update({
        where: {
          chapterId_meetingDate: { chapterId, meetingDate },
        },
        data: { reportGeneratedAt },
      });
    }

    return NextResponse.json({
      sentTo: recipients,
      reportGeneratedAt: completion ? reportGeneratedAt.toISOString() : null,
      resent: !!completion?.reportGeneratedAt,
    });
  } catch (error) {
    console.error("Error distributing post-meeting report:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
