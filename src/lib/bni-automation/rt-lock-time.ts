/**
 * R&T lock - app-side time helper.
 *
 * The worker owns the lock's clock (worker/src/utils/rt-lock-time.ts: cycle, window,
 * quiet period). The app only needs to answer one question for a deck request: which
 * meeting is it for, on the CHAPTER's own calendar? That "YYYY-MM-DD" is the key the
 * worker stamps on the lock job (`resultData.rtLock.meetingDate`), so the two sides must
 * derive it the same way: the chapter's timezone, never the host's.
 *
 * This file is deliberately self-contained (it does not import `@/lib/ppt/cutoff-timestamp`):
 * the lock lookup must not break if a test or a caller stubs that module, and the contract is
 * pinned by fixtures in __tests__/rt-lock-time.test.ts that match the worker's instants.
 */

// Constructing an Intl.DateTimeFormat is far more expensive than using one; build each once.
const ymdFormatters = new Map<string, Intl.DateTimeFormat>();

function ymdFormatter(timezone: string): Intl.DateTimeFormat {
  let fmt = ymdFormatters.get(timezone);
  if (!fmt) {
    // en-US + numeric parts read through formatToParts: independent of locale separators.
    fmt = new Intl.DateTimeFormat("en-US", {
      timeZone: timezone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    });
    ymdFormatters.set(timezone, fmt);
  }
  return fmt;
}

/**
 * The calendar date of `instant` in `timezone`, as "YYYY-MM-DD".
 * Throws (RangeError) for an unknown timezone or an invalid Date rather than guessing.
 */
export function chapterLocalYmd(instant: Date, timezone: string): string {
  const parts: Record<string, string> = {};
  for (const part of ymdFormatter(timezone).formatToParts(instant)) parts[part.type] = part.value;
  const year = parts.year.padStart(4, "0");
  return `${year}-${parts.month}-${parts.day}`;
}

// ---------------------------------------------------------------------------
// T3: the lock WINDOW on the chapter's own calendar
// ---------------------------------------------------------------------------
//
// The submit-route guard and "Fetch now" must know whether it is still the chapter's lock window, and
// when the cutoff and the end of the meeting day are. This is the worker's cycle arithmetic
// (worker/src/utils/rt-lock-time.ts), instant for instant; the fixtures in
// __tests__/rt-lock-time.test.ts are the same ones. It stays self-contained for the reason given at
// the top of this file.
//
//   cutoffAt(M)    = M + slipCutoffDayOffset days, at slipCutoffTimeOfDay, in the CHAPTER timezone
//   windowEndAt(M) = start of the day after M in the chapter timezone, minus 1 ms
//
// Kronos (Asia/Kolkata, WEDNESDAY, -1, "21:30"), meeting 2026-10-07:
//   cutoffAt = 2026-10-06T16:00:00.000Z (Tue 21:30 IST), windowEndAt = 2026-10-07T18:29:59.999Z.

export type RtLockMeetingDay = "SUNDAY" | "MONDAY" | "TUESDAY" | "WEDNESDAY" | "THURSDAY" | "FRIDAY" | "SATURDAY";

/** The chapter columns the lock needs. Mirrors the Prisma Chapter row. */
export interface RtLockChapter {
  meetingDay: RtLockMeetingDay;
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

const MEETING_DAY_NUMBER: Record<RtLockMeetingDay, number> = {
  SUNDAY: 0,
  MONDAY: 1,
  TUESDAY: 2,
  WEDNESDAY: 3,
  THURSDAY: 4,
  FRIDAY: 5,
  SATURDAY: 6,
};
const WEEKDAY_TO_NUM: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
const DEFAULT_DAY_OFFSET = -1;
const DEFAULT_CUTOFF_HOUR = 21;
const DEFAULT_CUTOFF_MINUTE = 30;

interface LocalParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  weekday: string;
}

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
  const parts: Record<string, string> = {};
  for (const p of localPartsFormatter(timezone).formatToParts(instant)) parts[p.type] = p.value;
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
  // Two corrections converge for every IANA zone; the second re-reads the offset at the corrected
  // instant, which matters only when it crosses a DST transition.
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

function ymdString(year: number, month: number, day: number): string {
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
  const hour = time?.hour ?? DEFAULT_CUTOFF_HOUR;
  const minute = time?.minute ?? DEFAULT_CUTOFF_MINUTE;

  const cutoffDay = addDaysYmd(meeting, offset);
  const cutoffAt = chapterLocalToUtc(cutoffDay.year, cutoffDay.month, cutoffDay.day, hour, minute, chapter.timezone);
  const nextDay = addDaysYmd(meeting, 1);
  const windowEndAt = new Date(chapterLocalToUtc(nextDay.year, nextDay.month, nextDay.day, 0, 0, chapter.timezone).getTime() - 1);

  return { meetingDate: ymdString(meeting.year, meeting.month, meeting.day), cutoffAt, windowEndAt };
}

/**
 * The cycle of the chapter's upcoming meeting as seen at `now`: today if today is the meeting day in
 * the chapter's timezone, otherwise the next occurrence. Throws for an unknown timezone or meeting day.
 */
export function getRtLockCycle(now: Date, chapter: RtLockChapter): RtLockCycle {
  const meetingDayNumber = MEETING_DAY_NUMBER[chapter.meetingDay];
  if (meetingDayNumber === undefined) throw new Error(`Unknown meeting day "${chapter.meetingDay}"`);
  const today = localParts(now, chapter.timezone);
  const weekday = WEEKDAY_TO_NUM[today.weekday];
  if (weekday === undefined) {
    throw new Error(`Unable to resolve chapter-local weekday for timezone ${chapter.timezone}`);
  }
  const daysUntilMeeting = (meetingDayNumber - weekday + 7) % 7;
  return cycleForMeeting(addDaysYmd(today, daysUntilMeeting), chapter);
}

/** The cycle of a NAMED meeting ("YYYY-MM-DD"), independent of today. */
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

/** "Tue 6 Oct, 21:41 IST": deterministic, English, 24-hour, in the chapter timezone. */
export function formatChapterTime(instant: Date, timezone: string): string {
  const p = zonedParts(instant, timezone);
  return `${p.weekday} ${p.day} ${p.month}, ${p.hour}:${p.minute} ${p.zone}`;
}

/** "21:30 IST": the clock part of formatChapterTime. */
export function formatChapterClock(instant: Date, timezone: string): string {
  const p = zonedParts(instant, timezone);
  return `${p.hour}:${p.minute} ${p.zone}`;
}

function zonedParts(instant: Date, timezone: string) {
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
  return {
    weekday: p.weekday,
    day: p.day,
    month: p.month,
    hour: String(parseInt(p.hour, 10) % 24).padStart(2, "0"),
    minute: p.minute,
    zone: timezone === "Asia/Kolkata" ? "IST" : p.timeZoneName,
  };
}

/** "Wed 7 Oct" for a "YYYY-MM-DD" meeting date. Calendar arithmetic only, so it is timezone-free. */
export function formatMeetingDay(meetingDate: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(meetingDate);
  if (!m) throw new Error(`Expected YYYY-MM-DD, received "${meetingDate}"`);
  const fmt = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", weekday: "short", day: "numeric", month: "short" });
  const p: Record<string, string> = {};
  for (const part of fmt.formatToParts(new Date(Date.UTC(parseInt(m[1], 10), parseInt(m[2], 10) - 1, parseInt(m[3], 10))))) p[part.type] = part.value;
  return `${p.weekday} ${p.day} ${p.month}`;
}
