// R15 MR-D — "Current period" = the month of the chapter's NEXT upcoming
// meeting (chapter-local). This is NOT the calendar month: on the last
// meeting of May (e.g. Wed May 27 for Kronos) the period flips to June
// after the meeting completes, even though the calendar still says May.
//
// The flip is keyed off `meetingDayCutoffTime` applied to the meeting day
// in the chapter's timezone. If not supplied, falls back to end-of-day.
// R14's `Chapter.slipCutoffTimeOfDay` is a sensible candidate to pass in.

import type { MeetingDay } from "@prisma/client";

const WEEKDAY_NUM: Record<string, number> = {
  Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6,
};

const MEETING_DAY_NUM: Record<MeetingDay, number> = {
  SUNDAY: 0,
  MONDAY: 1,
  TUESDAY: 2,
  WEDNESDAY: 3,
  THURSDAY: 4,
  FRIDAY: 5,
  SATURDAY: 6,
};

interface ChapterLocalParts {
  year: number;
  month: number; // 1-12
  day: number;
  hour: number; // 0-23
  minute: number;
  weekdayShort: string; // "Sun" .. "Sat"
}

function getChapterLocalParts(now: Date, timezone: string): ChapterLocalParts {
  const fmt = new Intl.DateTimeFormat("en-GB", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    weekday: "short",
    hour12: false,
  });
  const parts: Record<string, string> = {};
  for (const p of fmt.formatToParts(now)) parts[p.type] = p.value;
  // Intl with hour12:false can emit "24" for midnight on some runtimes — normalize.
  const hourRaw = parts.hour ?? "0";
  const hour = hourRaw === "24" ? 0 : parseInt(hourRaw, 10);
  return {
    year: parseInt(parts.year ?? "0", 10),
    month: parseInt(parts.month ?? "0", 10),
    day: parseInt(parts.day ?? "0", 10),
    hour,
    minute: parseInt(parts.minute ?? "0", 10),
    weekdayShort: parts.weekday ?? "",
  };
}

function parseHHMM(s: string | undefined): { hour: number; minute: number } | null {
  if (!s) return null;
  const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(s);
  if (!m) return null;
  return { hour: parseInt(m[1], 10), minute: parseInt(m[2], 10) };
}

function formatYearMonth(year: number, month: number): string {
  return `${year}-${month.toString().padStart(2, "0")}`;
}

/**
 * Return the YYYY-MM of the chapter's next upcoming meeting in chapter-local
 * time. On meeting day BEFORE the cutoff, the next meeting is today; AFTER
 * the cutoff, it's next week's meeting.
 *
 * @param now System Date (any timezone — interpreted as instant in time).
 * @param meetingDay The chapter's weekly meeting day (Prisma enum).
 * @param timezone IANA timezone name, e.g. "Asia/Kolkata".
 * @param meetingDayCutoffTime "HH:MM" in chapter-local time. After this time on
 *   meeting day, the period advances to next week's meeting. Defaults to
 *   "23:59" (end-of-day). Pass `Chapter.slipCutoffTimeOfDay` to use the R14
 *   slip-cutoff as the boundary.
 */
export function getCurrentPeriodMonth(
  now: Date,
  meetingDay: MeetingDay,
  timezone: string,
  meetingDayCutoffTime?: string,
): string {
  const local = getChapterLocalParts(now, timezone);
  const currentDayNum = WEEKDAY_NUM[local.weekdayShort];
  if (currentDayNum === undefined) {
    // Shouldn't happen with valid timezone strings — fall back to chapter-local month.
    return formatYearMonth(local.year, local.month);
  }
  const meetingDayNum = MEETING_DAY_NUM[meetingDay];

  let daysAhead = (meetingDayNum - currentDayNum + 7) % 7;

  if (daysAhead === 0) {
    // Today is meeting day. Decide whether the meeting has already happened.
    const cutoff = parseHHMM(meetingDayCutoffTime) ?? { hour: 23, minute: 59 };
    const nowMinutes = local.hour * 60 + local.minute;
    const cutoffMinutes = cutoff.hour * 60 + cutoff.minute;
    if (nowMinutes > cutoffMinutes) {
      daysAhead = 7; // next week's meeting
    }
  }

  // Compute the YYYY-MM of (chapter-local today + daysAhead). Using UTC
  // arithmetic on a "synthetic" date built from chapter-local Y/M/D so the
  // addition doesn't accidentally shift across timezone boundaries.
  const synth = new Date(Date.UTC(local.year, local.month - 1, local.day));
  synth.setUTCDate(synth.getUTCDate() + daysAhead);
  return formatYearMonth(synth.getUTCFullYear(), synth.getUTCMonth() + 1);
}

/**
 * Convenience: a member's MonthlyScore is "in progress" iff its `month`
 * field equals `getCurrentPeriodMonth(now, chapter)`. Pass through.
 */
export function isInProgressMonth(
  scoreMonth: string,
  now: Date,
  meetingDay: MeetingDay,
  timezone: string,
  meetingDayCutoffTime?: string,
): boolean {
  return scoreMonth === getCurrentPeriodMonth(now, meetingDay, timezone, meetingDayCutoffTime);
}
