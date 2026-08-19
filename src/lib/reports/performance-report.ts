/**
 * Performance reporting — aggregates chapter metrics from RawActivityData
 * and MonthlyScore for the Performance Reporting spec (Section 10).
 */

export interface PerformanceReportRow {
  memberId: string;
  name: string;
  company: string;
  oneToOnes: number;
  referralsGiven: number;
  referralsReceived: number;
  visitorsInvited: number;
  revenueGenerated: number;
  attendanceRate: number;
  attendanceCount: number;
  totalMeetings: number;
}

export interface PerformanceReportSummary {
  reportMonth: string;
  oneToOnesTotal: number;
  referralsGivenTotal: number;
  referralsReceivedTotal: number;
  visitorsTotal: number;
  revenueTotal: number;
  averageAttendanceRate: number;
  memberCount: number;
}

export interface RawActivityRow {
  memberId: string;
  memberName: string;
  company: string;
  oneToOnes: number;
  referralsGiven: number;
  referralsReceived: number;
  visitorsInvited: number;
  tyfcbValue: number;
  attendanceRate: number;
  attendanceCount: number;
  totalMeetings: number;
}

export function aggregatePerformanceReport(
  reportMonth: string,
  rows: RawActivityRow[],
): { summary: PerformanceReportSummary; members: PerformanceReportRow[] } {
  const members: PerformanceReportRow[] = rows.map((r) => ({
    memberId: r.memberId,
    name: r.memberName,
    company: r.company,
    oneToOnes: r.oneToOnes,
    referralsGiven: r.referralsGiven,
    referralsReceived: r.referralsReceived,
    visitorsInvited: r.visitorsInvited,
    revenueGenerated: Number(r.tyfcbValue),
    attendanceRate: Number(r.attendanceRate),
    attendanceCount: r.attendanceCount,
    totalMeetings: r.totalMeetings,
  }));

  const memberCount = members.length || 1;
  const sum = (fn: (m: PerformanceReportRow) => number) =>
    members.reduce((acc, m) => acc + fn(m), 0);

  return {
    summary: {
      reportMonth,
      oneToOnesTotal: sum((m) => m.oneToOnes),
      referralsGivenTotal: sum((m) => m.referralsGiven),
      referralsReceivedTotal: sum((m) => m.referralsReceived),
      visitorsTotal: sum((m) => m.visitorsInvited),
      revenueTotal: Math.round(sum((m) => m.revenueGenerated) * 100) / 100,
      averageAttendanceRate:
        Math.round((sum((m) => m.attendanceRate) / memberCount) * 10) / 10,
      memberCount: members.length,
    },
    members: members.sort((a, b) => b.referralsGiven - a.referralsGiven),
  };
}

export function orderMembersBySeating<T extends { memberId: string }>(
  members: T[],
  seatingMemberIds: string[],
): T[] {
  if (seatingMemberIds.length === 0) return members;
  const byId = new Map(members.map((m) => [m.memberId, m]));
  const seated: T[] = [];
  const seen = new Set<string>();
  for (const id of seatingMemberIds) {
    const member = byId.get(id);
    if (member && !seen.has(id)) {
      seated.push(member);
      seen.add(id);
    }
  }
  const rest = members.filter((m) => !seen.has(m.memberId));
  return [...seated, ...rest];
}
