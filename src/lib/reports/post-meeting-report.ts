/**
 * Post-meeting reporting — aggregates a single meeting's metrics from
 * AttendanceRecord + RawActivityData (slipsDraft or CURRENT_MONTH rows).
 */

export type PostMeetingAttendanceStatus = "PRESENT" | "ABSENT" | "SUB";

export interface PostMeetingMemberActivity {
  oneToOnes: number;
  referralsGiven: number;
  referralsReceived: number;
  visitorsInvited: number;
  revenueGenerated: number;
}

export interface PostMeetingMemberInput {
  memberId: string;
  name: string;
  company: string;
  attendanceStatus: PostMeetingAttendanceStatus;
  activity: PostMeetingMemberActivity;
}

export interface PostMeetingAttendanceSummary {
  present: number;
  absent: number;
  substitute: number;
  total: number;
  attendanceRate: number;
}

export interface PostMeetingReportSummary {
  meetingDate: string;
  oneToOnesTotal: number;
  referralsGivenTotal: number;
  referralsReceivedTotal: number;
  visitorsTotal: number;
  revenueTotal: number;
  attendance: PostMeetingAttendanceSummary;
  memberCount: number;
}

export interface PostMeetingMemberRow {
  memberId: string;
  name: string;
  company: string;
  attendanceStatus: PostMeetingAttendanceStatus;
  oneToOnes: number;
  referralsGiven: number;
  referralsReceived: number;
  visitorsInvited: number;
  revenueGenerated: number;
}

export interface PostMeetingReport {
  summary: PostMeetingReportSummary;
  members: PostMeetingMemberRow[];
}

export interface SlipsDraftActivity {
  meetingDate?: string | null;
  oneToOnes?: number;
  referralsGiven?: number;
  referralsReceived?: number;
  visitorsInvited?: number;
  tyfcbValue?: number;
}

export interface RawActivitySourceRow {
  reportType: "MONTHLY" | "CURRENT_MONTH";
  oneToOnes: number;
  referralsGiven: number;
  referralsReceived: number;
  visitorsInvited: number;
  tyfcbValue: number;
  rawRowData?: unknown;
}

const ZERO_ACTIVITY: PostMeetingMemberActivity = {
  oneToOnes: 0,
  referralsGiven: 0,
  referralsReceived: 0,
  visitorsInvited: 0,
  revenueGenerated: 0,
};

export function extractMeetingActivity(
  meetingDate: string,
  rows: RawActivitySourceRow[],
): PostMeetingMemberActivity {
  const monthlyRow = rows.find((r) => r.reportType === "MONTHLY");
  const currentMonthRow = rows.find((r) => r.reportType === "CURRENT_MONTH");

  for (const row of [monthlyRow, currentMonthRow]) {
    if (!row?.rawRowData) continue;
    const raw = row.rawRowData as { slipsDraft?: SlipsDraftActivity } | null;
    const slips = raw?.slipsDraft;
    if (slips && slips.meetingDate === meetingDate) {
      return {
        oneToOnes: slips.oneToOnes ?? 0,
        referralsGiven: slips.referralsGiven ?? 0,
        referralsReceived: slips.referralsReceived ?? 0,
        visitorsInvited: slips.visitorsInvited ?? 0,
        revenueGenerated: Number(slips.tyfcbValue ?? 0),
      };
    }
  }

  if (currentMonthRow) {
    return {
      oneToOnes: currentMonthRow.oneToOnes,
      referralsGiven: currentMonthRow.referralsGiven,
      referralsReceived: currentMonthRow.referralsReceived,
      visitorsInvited: currentMonthRow.visitorsInvited,
      revenueGenerated: Number(currentMonthRow.tyfcbValue),
    };
  }

  return ZERO_ACTIVITY;
}

export function aggregatePostMeetingReport(
  meetingDate: string,
  members: PostMeetingMemberInput[],
): PostMeetingReport {
  const memberRows: PostMeetingMemberRow[] = members.map((m) => ({
    memberId: m.memberId,
    name: m.name,
    company: m.company,
    attendanceStatus: m.attendanceStatus,
    oneToOnes: m.activity.oneToOnes,
    referralsGiven: m.activity.referralsGiven,
    referralsReceived: m.activity.referralsReceived,
    visitorsInvited: m.activity.visitorsInvited,
    revenueGenerated: m.activity.revenueGenerated,
  }));

  const present = memberRows.filter((m) => m.attendanceStatus === "PRESENT").length;
  const absent = memberRows.filter((m) => m.attendanceStatus === "ABSENT").length;
  const substitute = memberRows.filter((m) => m.attendanceStatus === "SUB").length;
  const total = memberRows.length;
  const attendanceRate =
    total > 0 ? Math.round((present / total) * 1000) / 10 : 0;

  const sum = (fn: (m: PostMeetingMemberRow) => number) =>
    memberRows.reduce((acc, m) => acc + fn(m), 0);

  return {
    summary: {
      meetingDate,
      oneToOnesTotal: sum((m) => m.oneToOnes),
      referralsGivenTotal: sum((m) => m.referralsGiven),
      referralsReceivedTotal: sum((m) => m.referralsReceived),
      visitorsTotal: sum((m) => m.visitorsInvited),
      revenueTotal: Math.round(sum((m) => m.revenueGenerated) * 100) / 100,
      attendance: {
        present,
        absent,
        substitute,
        total,
        attendanceRate,
      },
      memberCount: memberRows.length,
    },
    members: memberRows.sort((a, b) => b.referralsGiven - a.referralsGiven),
  };
}
