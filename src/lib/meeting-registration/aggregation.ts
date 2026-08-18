import type { MeetingRegistrationStatus } from "@prisma/client";

export interface MeetingRegistrationMemberRow {
  memberId: string;
  name: string;
  company: string;
  response: MeetingRegistrationStatus | null;
  submittedAt: string | null;
}

export interface MeetingRegistrationSummary {
  totalMembers: number;
  totalResponses: number;
  attending: number;
  maybe: number;
  notAttending: number;
  noResponse: number;
}

export function aggregateMeetingRegistrations(
  members: Array<{ id: string; firstName: string; lastName: string; company: string }>,
  registrations: Array<{
    memberId: string;
    response: MeetingRegistrationStatus;
    submittedAt: Date;
  }>,
): { summary: MeetingRegistrationSummary; members: MeetingRegistrationMemberRow[] } {
  const byMember = new Map(
    registrations.map((r) => [
      r.memberId,
      { response: r.response, submittedAt: r.submittedAt.toISOString() },
    ]),
  );

  let attending = 0;
  let maybe = 0;
  let notAttending = 0;

  const memberRows: MeetingRegistrationMemberRow[] = members.map((m) => {
    const reg = byMember.get(m.id);
    if (reg?.response === "ATTENDING") attending += 1;
    if (reg?.response === "MAYBE") maybe += 1;
    if (reg?.response === "NOT_ATTENDING") notAttending += 1;

    return {
      memberId: m.id,
      name: `${m.firstName} ${m.lastName}`.trim(),
      company: m.company,
      response: reg?.response ?? null,
      submittedAt: reg?.submittedAt ?? null,
    };
  });

  const totalResponses = attending + maybe + notAttending;

  return {
    summary: {
      totalMembers: members.length,
      totalResponses,
      attending,
      maybe,
      notAttending,
      noResponse: members.length - totalResponses,
    },
    members: memberRows,
  };
}
