/**
 * R&T lock time helpers.
 *
 * "Meeting M" is the chapter's upcoming meeting, resolved on the CHAPTER's own
 * calendar: today if today is the meeting day in the chapter timezone,
 * otherwise the next occurrence. Everything here uses `chapter.timezone`
 * only; the schedule's own timezone is for cron evaluation and must never
 * decide when the cutoff is (defect #4), and the host's local date must never
 * decide which meeting is "next" (defect #10: between Thu 00:00 and 05:30 IST
 * the UTC date is still Wednesday).
 *
 *   cutoffAt(M)    = M + slipCutoffDayOffset days, at slipCutoffTimeOfDay (chapter tz)
 *   windowEndAt(M) = start of the day after M in the chapter tz, minus 1 ms
 *
 * Kronos (Asia/Kolkata, WEDNESDAY, -1, "21:30"), meeting 2026-10-07:
 *   cutoffAt    = 2026-10-06T16:00:00.000Z  (Tue 21:30 IST)
 *   windowEndAt = 2026-10-07T18:29:59.999Z  (Wed 23:59:59.999 IST)
 *
 * The app side has the same contract in src/lib/bni-automation/rt-lock-time.ts;
 * the fixtures in __tests__/rt-lock-time.test.ts are shared between the two.
 *
 * Pure functions: no database, no clock reads. The UTC instant for a chapter-local
 * wall-clock time is built with the inverse-format trick (as in
 * src/lib/ppt/cutoff-timestamp.ts), evaluated at the target instant so DST is correct.
 */

import {
  type MeetingDay,
  meetingDayToNumber,
  T1_EVENING_ANCHOR_HOUR,
  T1_EVENING_ANCHOR_MINUTE,
} from "./meeting-schedule";

/** The chapter columns the lock needs. Mirrors the Prisma Chapter row. */
export interface RtLockChapter {
  meetingDay: MeetingDay;
  timezone: string;
  /** Days before the meeting (non-positive). Default -1. */
  slipCutoffDayOffset?: number;
  /** 24-hour "HH:MM" in the chapter timezone. Default "21:30". */
  slipCutoffTimeOfDay?: string;
}

export interface RtLockCycle {
  /** Chapter-local calendar date of the meeting, "YYYY-MM-DD". */
  meetingDate: string;
  cutoffAt: Date;
  windowEndAt: Date;
}

const DEFAULT_DAY_OFFSET = -1;

const WEEKDAY_TO_NUM: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };

interface LocalParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  weekday: string;
}

// Constructing an Intl.DateTimeFormat is far more expensive than using one, and the main
// loop evaluates these helpers every iteration, so formatters are built once per timezone.
const localPartsFormatters = new Map<string, Intl.DateTimeFormat>();

function localPartsFormatter(timezone: string): Intl.DateTimeFormat {
  let fmt = localPartsFormatters.get(timezone);
  if (!fmt) {
    // en-US + hourCycle h23: stable "Sep", and "00" (never "24") at midnight.
    fmt = new Intl.DateTimeFormat("en-US", {
      timeZone: timezone,
      weekday: "short",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    });
    localPartsFormatters.set(timezone, fmt);
  }
  return fmt;
}

function localParts(instant: Date, timezone: string): LocalParts {
  const fmt = localPartsFormatter(timezone);
  const parts: Record<string, string> = {};
  for (const p of fmt.formatToParts(instant)) parts[p.type] = p.value;
  return {
    year: parseInt(parts.year, 10),
    month: parseInt(parts.month, 10),
    day: parseInt(parts.day, 10),
    hour: parseInt(parts.hour, 10) % 24,
    minute: parseInt(parts.minute, 10),
    weekday: parts.weekday,
  };
}

/** UTC instant whose chapter-local wall-clock is (y, m, d, h, min). Day overflow is normalised. */
function chapterLocalToUtc(year: number, month: number, day: number, hour: number, minute: number, timezone: string): Date {
  const targetMs = Date.UTC(year, month - 1, day, hour, minute);
  // Two corrections converge for every IANA zone: the second one re-reads the offset at the
  // corrected instant, which matters only when that instant crosses a DST transition.
  let candidate = new Date(targetMs);
  for (let i = 0; i < 2; i++) {
    const p = localParts(candidate, timezone);
    const observedMs = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute);
    candidate = new Date(targetMs - (observedMs - candidate.getTime()));
  }
  return candidate;
}

function parseHHMM(value: string | undefined): { hour: number; minute: number } | null {
  if (!value) return null;
  const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(value);
  return m ? { hour: parseInt(m[1], 10), minute: parseInt(m[2], 10) } : null;
}

function ymd(year: number, month: number, day: number): string {
  return `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

/** Calendar arithmetic only (not timezone maths), so UTC is the right tool. */
function addDaysYmd(date: { year: number; month: number; day: number }, days: number): { year: number; month: number; day: number } {
  const d = new Date(Date.UTC(date.year, date.month - 1, date.day + days));
  return { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, day: d.getUTCDate() };
}

function cycleForMeeting(meeting: { year: number; month: number; day: number }, chapter: RtLockChapter): RtLockCycle {
  const offset = chapter.slipCutoffDayOffset ?? DEFAULT_DAY_OFFSET;
  const time = parseHHMM(chapter.slipCutoffTimeOfDay);
  const hour = time?.hour ?? T1_EVENING_ANCHOR_HOUR;
  const minute = time?.minute ?? T1_EVENING_ANCHOR_MINUTE;

  const cutoffDay = addDaysYmd(meeting, offset);
  const cutoffAt = chapterLocalToUtc(cutoffDay.year, cutoffDay.month, cutoffDay.day, hour, minute, chapter.timezone);

  const nextDay = addDaysYmd(meeting, 1);
  const windowEndAt = new Date(chapterLocalToUtc(nextDay.year, nextDay.month, nextDay.day, 0, 0, chapter.timezone).getTime() - 1);

  return { meetingDate: ymd(meeting.year, meeting.month, meeting.day), cutoffAt, windowEndAt };
}

/**
 * The cycle of the chapter's upcoming meeting as seen at `now`.
 * Throws (RangeError) for an unknown timezone and for an invalid meetingDay.
 */
export function getRtLockCycle(now: Date, chapter: RtLockChapter): RtLockCycle {
  const today = localParts(now, chapter.timezone);
  const weekday = WEEKDAY_TO_NUM[today.weekday];
  if (weekday === undefined) {
    throw new Error(`Unable to resolve chapter-local weekday for timezone ${chapter.timezone}`);
  }
  const daysUntilMeeting = (meetingDayToNumber(chapter.meetingDay) - weekday + 7) % 7;
  return cycleForMeeting(addDaysYmd(today, daysUntilMeeting), chapter);
}

/**
 * The cycle of a NAMED meeting ("YYYY-MM-DD", the chapter's own calendar date), independent of
 * today. The lock job records its meeting, and the claim filter needs that meeting's window even
 * when the job is claimed after the meeting day has ended (an RT_LOCK claimed a week late must be
 * recognised as expired, not mistaken for next week's lock).
 */
export function getRtLockCycleForMeeting(meetingDate: string, chapter: RtLockChapter): RtLockCycle {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(meetingDate);
  if (!m) throw new Error(`Expected YYYY-MM-DD, received "${meetingDate}"`);
  return cycleForMeeting({ year: parseInt(m[1], 10), month: parseInt(m[2], 10), day: parseInt(m[3], 10) }, chapter);
}

/** True from the cutoff (inclusive) to the end of the meeting day (inclusive). */
export function isInRtLockWindow(now: Date, cycle: RtLockCycle): boolean {
  const t = now.getTime();
  return cycle.cutoffAt.getTime() <= t && t <= cycle.windowEndAt.getTime();
}

/** The first cutoff strictly after `now`. */
export function nextRtLockCutoff(now: Date, chapter: RtLockChapter): Date {
  const current = getRtLockCycle(now, chapter);
  if (current.cutoffAt.getTime() > now.getTime()) return current.cutoffAt;
  const [y, m, d] = current.meetingDate.split("-").map(Number);
  return cycleForMeeting(addDaysYmd({ year: y, month: m, day: d }, 7), chapter).cutoffAt;
}

/** When the quiet period (only RT_LOCK jobs are claimed) begins for a cycle. */
export function quietStartAt(cycle: RtLockCycle, quietMs: number): Date {
  return new Date(cycle.cutoffAt.getTime() - quietMs);
}

/** "Tue 6 Oct, 21:41 IST" — deterministic, English, 24-hour, in the chapter timezone. */
export function formatChapterTime(instant: Date, timezone: string): string {
  const fmt = new Intl.DateTimeFormat("en-US", {
    timeZone: timezone,
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
    timeZoneName: "short",
  });
  const p: Record<string, string> = {};
  for (const part of fmt.formatToParts(instant)) p[part.type] = part.value;
  const zone = timezone === "Asia/Kolkata" ? "IST" : p.timeZoneName;
  const hour = String(parseInt(p.hour, 10) % 24).padStart(2, "0");
  return `${p.weekday} ${p.day} ${p.month}, ${hour}:${p.minute} ${zone}`;
}

/**
 * A host-local midnight on the given calendar day. BNI Connect's Slips Audit
 * date is a calendar date, and the worker compares it with host-local getters,
 * so the target date must be built the same way (never via UTC).
 */
export function ymdToLocalDate(value: string): Date {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!m) throw new Error(`Expected YYYY-MM-DD, received "${value}"`);
  return new Date(parseInt(m[1], 10), parseInt(m[2], 10) - 1, parseInt(m[3], 10));
}
