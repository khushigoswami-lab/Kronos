import { prisma } from "@/lib/prisma";
import { nextDay, type Day } from "date-fns";
import type { MeetingDay } from "@prisma/client";

// ============================================================================
// Showrunner meeting-data aggregation — one read endpoint powering the
// /showrunner overview (member stats, attendance, pending work, last deck).
// ============================================================================

/** JS Date#getDay() value per MeetingDay enum. */
const MEETING_DAY_INDEX: Record<MeetingDay, number> = {
  SUNDAY: 0,
  MONDAY: 1,
  TUESDAY: 2,
  WEDNESDAY: 3,
  THURSDAY: 4,
  FRIDAY: 5,
  SATURDAY: 6,
};

function toDateOnlyIso(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export interface ShowrunnerSummary {
  members: {
    active: number;
    onLeave: number;
    inactive: number;
    total: number;
  };
  attendance: {
    latestMeetingDate: string | null;
    absences: number;
    subs: number;
    recordsCount: number;
  };
  profileSubmissions: { pending: number };
  scripts: { count: number };
  todos: { open: number; total: number };
  seating: { published: boolean };
  lastDeck: { slidesCount: number | null; generatedAt: string | null } | null;
  nextMeetingDate: string;
}

/**
 * Aggregate the chapter's meeting data for the Showrunner overview.
 * `nextMeetingDate` uses date-fns nextDay — the upcoming occurrence of the
 * chapter's meeting day, matching the GenerateDeckPanel default convention.
 */
export async function buildShowrunnerSummary(
  chapterId: string,
): Promise<ShowrunnerSummary> {
  const [
    chapter,
    members,
    attendanceLatest,
    pendingReviews,
    scriptsCount,
    todos,
    seating,
  ] = await Promise.all([
    prisma.chapter.findUnique({
      where: { id: chapterId },
      select: {
        meetingDay: true,
        lastDeckNumbering: true,
      },
    }),
    prisma.member.groupBy({
      by: ["status"],
      where: { chapterId },
      _count: { _all: true },
    }),
    prisma.attendanceRecord.findFirst({
      where: { chapterId },
      orderBy: { meetingDate: "desc" },
      select: { meetingDate: true, status: true },
    }),
    prisma.profileSubmission.count({
      where: {
        status: "PENDING",
        memberProfile: { member: { chapterId } },
      },
    }),
    prisma.meetingScript.count({ where: { chapterId } }),
    prisma.presidentTodo.groupBy({
      by: ["isCompleted"],
      where: { chapterId },
      _count: { _all: true },
    }),
    prisma.seatingOrder.findFirst({
      where: { chapterId, status: "PUBLISHED" },
      select: { id: true },
    }),
  ]);

  const byStatus = new Map(
    members.map((m) => [m.status, m._count._all]),
  );
  const memberCounts = {
    active: byStatus.get("ACTIVE") ?? 0,
    onLeave: byStatus.get("ON_LEAVE") ?? 0,
    inactive: byStatus.get("INACTIVE") ?? 0,
  };

  let absences = 0;
  let subs = 0;
  let recordsCount = 0;
  let latestMeetingDate: string | null = null;
  if (attendanceLatest) {
    latestMeetingDate = toDateOnlyIso(attendanceLatest.meetingDate);
    const counts = await prisma.attendanceRecord.groupBy({
      by: ["status"],
      where: {
        chapterId,
        meetingDate: attendanceLatest.meetingDate,
      },
      _count: { _all: true },
    });
    for (const c of counts) {
      if (c.status === "ABSENT") absences = c._count._all;
      if (c.status === "SUB") subs = c._count._all;
    }
    recordsCount = counts.reduce((sum, c) => sum + c._count._all, 0);
  }

  const todoTotals = todos.reduce(
    (acc, t) => {
      acc.total += t._count._all;
      if (!t.isCompleted) acc.open += t._count._all;
      return acc;
    },
    { open: 0, total: 0 },
  );

  const numbering = chapter?.lastDeckNumbering as
    | { slidesCount?: number; generatedAt?: string }
    | null
    | undefined;

  const nextMeeting = nextDay(
    new Date(),
    MEETING_DAY_INDEX[chapter?.meetingDay ?? "WEDNESDAY"] as Day,
  );

  return {
    members: { ...memberCounts, total: memberCounts.active + memberCounts.onLeave + memberCounts.inactive },
    attendance: { latestMeetingDate, absences, subs, recordsCount },
    profileSubmissions: { pending: pendingReviews },
    scripts: { count: scriptsCount },
    todos: todoTotals,
    seating: { published: !!seating },
    lastDeck: numbering?.slidesCount
      ? {
          slidesCount: numbering.slidesCount,
          generatedAt: numbering.generatedAt ?? null,
        }
      : null,
    nextMeetingDate: toDateOnlyIso(nextMeeting),
  };
}
