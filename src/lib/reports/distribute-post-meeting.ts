import { prisma } from "@/lib/prisma";
import { sendPostMeetingReportEmail } from "@/lib/email";
import { createNotification } from "@/lib/notifications/create-notification";
import {
  aggregatePostMeetingReport,
  extractMeetingActivity,
} from "@/lib/reports/post-meeting-report";
import type { PostMeetingAttendanceStatus } from "@/lib/reports/post-meeting-report";
import { computeFormMonitoring } from "@/lib/vp/form-monitoring";
import {
  sendWhatsAppTemplate,
  WHATSAPP_TEMPLATE_POST_MEETING,
} from "@/lib/whatsapp/cloud-api";
import { resolveWhatsAppCredentials } from "@/lib/whatsapp/credentials";

export class DistributeError extends Error {
  constructor(
    message: string,
    public readonly status: number,
  ) {
    super(message);
    this.name = "DistributeError";
  }
}

function parseMeetingDate(value: string): Date {
  const d = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(d.getTime())) throw new Error("Invalid date");
  return d;
}

function uniqueEmails(
  rows: Array<{
    email: string | null;
    status?: string | null;
  }>,
): string[] {
  const emails = new Set<string>();
  for (const row of rows) {
    if (row.status && row.status !== "ACTIVE") continue;
    if (!row.email) continue;
    emails.add(row.email);
  }
  return Array.from(emails);
}

export async function distributePostMeetingReport(opts: {
  chapterId: string;
  meetingDateIso: string;
  origin?: string;
}): Promise<{
  sentTo: string[];
  reportGeneratedAt: Date | null;
  resent: boolean;
  whatsappSent: number;
}> {
  const meetingDate = parseMeetingDate(opts.meetingDateIso);
  const reportMonth = opts.meetingDateIso.slice(0, 7);

  const [chapter, members, attendanceRecords, activityRows, completion, todoCounts] =
    await Promise.all([
      prisma.chapter.findUnique({
        where: { id: opts.chapterId },
        select: {
          id: true,
          name: true,
          whatsappPhoneNumberId: true,
          whatsappTokenCiphertext: true,
          whatsappTokenIv: true,
          users: {
            select: {
              id: true,
              email: true,
              status: true,
            },
          },
        },
      }),
      prisma.member.findMany({
        where: { chapterId: opts.chapterId, status: "ACTIVE" },
        select: {
          id: true,
          firstName: true,
          lastName: true,
          company: true,
          email: true,
          phone: true,
          user: { select: { id: true } },
          profile: {
            select: {
              profileToken: true,
              displayFirstName: true,
              displayLastName: true,
              companyName: true,
              presentingCategory: true,
              phoneNumber: true,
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
        where: { chapterId: opts.chapterId, meetingDate },
        select: { memberId: true, status: true },
      }),
      prisma.rawActivityData.findMany({
        where: {
          chapterId: opts.chapterId,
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
          chapterId_meetingDate: { chapterId: opts.chapterId, meetingDate },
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
        where: { chapterId: opts.chapterId },
        _count: { _all: true },
      }),
    ]);

  if (!chapter) {
    throw new DistributeError("Chapter not found", 404);
  }

  const operatorEmails = uniqueEmails(chapter.users);
  const memberEmails = uniqueEmails(
    members.map((m) => ({ email: m.email, status: "ACTIVE" })),
  );
  const recipients = Array.from(new Set([...operatorEmails, ...memberEmails]));
  if (recipients.length === 0) {
    throw new DistributeError("No chapter admin recipients found", 400);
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
      opts.meetingDateIso,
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

  const report = aggregatePostMeetingReport(opts.meetingDateIso, memberInputs, {
    roleCompletion,
    missingDataAlerts,
  });

  await sendPostMeetingReportEmail({
    to: recipients,
    chapterName: chapter.name,
    meetingDate: opts.meetingDateIso,
    report,
  });

  const credentials = await resolveWhatsAppCredentials(chapter);
  let whatsappSent = 0;
  const shareUrl = opts.origin
    ? `${opts.origin}/post-meeting?meetingDate=${opts.meetingDateIso}`
    : "";
  if (credentials) {
    for (const member of members) {
      const phone = member.phone || member.profile?.phoneNumber;
      if (!phone) continue;
      if (member.user?.id) {
        // Operators with a User also get a bell; still send WA if they have a phone.
      }
      const result = await sendWhatsAppTemplate({
        credentials,
        to: phone,
        templateName: WHATSAPP_TEMPLATE_POST_MEETING,
        bodyParameters: [chapter.name, opts.meetingDateIso, shareUrl],
      });
      if (result.ok) whatsappSent += 1;
    }
  }

  for (const user of chapter.users) {
    if (!user.id) continue;
    if (user.status && user.status !== "ACTIVE") continue;
    await createNotification(prisma, {
      chapterId: opts.chapterId,
      userId: user.id,
      title: "Post-meeting report sent",
      body: `The report for ${opts.meetingDateIso} was emailed to chapter operators and members.`,
    });
  }
  await createNotification(prisma, {
    chapterId: opts.chapterId,
    title: "Post-meeting report sent",
    body: `WhatsApp Cloud API sent ${whatsappSent} report message${whatsappSent === 1 ? "" : "s"} for ${opts.meetingDateIso}.`,
  });

  const reportGeneratedAt = new Date();
  if (completion) {
    await prisma.meetingCompletion.update({
      where: {
        chapterId_meetingDate: { chapterId: opts.chapterId, meetingDate },
      },
      data: { reportGeneratedAt },
    });
  }

  return {
    sentTo: recipients,
    reportGeneratedAt: completion ? reportGeneratedAt : null,
    resent: !!completion?.reportGeneratedAt,
    whatsappSent,
  };
}
