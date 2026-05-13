/**
 * Cutoff-window helper for R14 post-cutoff scheduling restrictions.
 *
 * The "cutoff window" is the contiguous period between a chapter's
 * slip-data cutoff (relative to the *upcoming* meeting) and the end of
 * that meeting day, both evaluated in the chapter's timezone.
 *
 *   Start = nextMeetingDate + slipCutoffDayOffset days at slipCutoffTimeOfDay (chapter-tz)
 *   End   = nextMeetingDate at 23:59:59 (chapter-tz)
 *
 * `isInCutoffWindow(now, chapter)` returns true iff `now` falls within
 * `[start, end]` inclusive, where "nextMeetingDate" is the upcoming
 * meeting (today if today is the meeting day; otherwise the next
 * occurrence later this week). Once the meeting day passes (≥ 00:00
 * the day after), the window closes; the next cycle's window has not
 * yet begun even if `dayOffset = -7` would technically place its
 * start before "now".
 *
 * With no cutoff config supplied, the defaults (`-1` / `"21:30"`)
 * match the pre-R14 T-1 evening-anchor behavior used by
 * `isAtT1EveningAnchor` in meeting-schedule.ts.
 *
 * Implementation approach
 * -----------------------
 * We compare in *minute-of-week* arithmetic in the chapter's local
 * time. This sidesteps DST entirely: we never construct a chapter-
 * local datetime as an absolute UTC instant, so DST transitions
 * (which shift UTC offsets for non-IST chapters like
 * America/New_York) cannot produce off-by-one-hour errors at the
 * window boundaries. We compute `now`'s chapter-local
 * minute-of-week, then linearize the candidate meeting (today's, or
 * the upcoming day-of-week) and its window around `now` so the check
 * is a plain numeric range comparison.
 *
 * Reuses `meetingDayToNumber` from meeting-schedule.ts for the
 * MeetingDay → 0..6 mapping, and the `T1_EVENING_ANCHOR_HOUR/MINUTE`
 * constants for default fallback values.
 */

import {
  type MeetingDay,
  meetingDayToNumber,
  T1_EVENING_ANCHOR_HOUR,
  T1_EVENING_ANCHOR_MINUTE,
} from "./meeting-schedule";

/**
 * Subset of chapter scheduling info needed by `isInCutoffWindow`.
 * Mirrors the shape of the Prisma Chapter row's relevant columns.
 */
export interface ChapterScheduleInfo {
  meetingDay: MeetingDay;
  timezone: string;
  /** Days before meeting (non-positive, -7..0). Default -1 (T-1). */
  slipCutoffDayOffset?: number;
  /** 24-hour HH:MM in chapter timezone. Default "21:30". */
  slipCutoffTimeOfDay?: string;
}

const MIN_PER_DAY = 24 * 60;
const MIN_PER_WEEK = 7 * MIN_PER_DAY;

/** Parse "HH:MM" 24-hour. Returns null on malformed input. */
function parseHHMM(s: string): { hour: number; minute: number } | null {
  const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(s);
  if (!m) return null;
  return { hour: parseInt(m[1], 10), minute: parseInt(m[2], 10) };
}

/**
 * Returns true when `now` falls inside the chapter's cutoff window:
 *   [cutoff_time(upcoming meeting), end of upcoming meeting day]
 * in the chapter's local timezone (inclusive on both ends).
 *
 * Defaults for missing/malformed config: slipCutoffDayOffset = -1,
 * slipCutoffTimeOfDay = "21:30" — matches `isAtT1EveningAnchor`'s
 * fallback so an un-configured chapter has window
 * `[T-1 21:30 chapter-tz, meetingDay 23:59:59 chapter-tz]`.
 */
export function isInCutoffWindow(now: Date, chapter: ChapterScheduleInfo): boolean {
  // 1. Extract chapter-local weekday / hour / minute from `now`.
  //    Same `Intl.DateTimeFormat` pattern as isAtT1EveningAnchor for consistency.
  const fmt = new Intl.DateTimeFormat("en-GB", {
    timeZone: chapter.timezone,
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
  const parts: Record<string, string> = {};
  for (const p of fmt.formatToParts(now)) parts[p.type] = p.value;

  const hourRaw = parts.hour ?? "0";
  // Intl with hour12:false can emit "24" for midnight on some runtimes — normalize.
  const hour = hourRaw === "24" ? 0 : parseInt(hourRaw, 10);
  const minute = parseInt(parts.minute ?? "0", 10);
  const weekday = parts.weekday;

  if (!weekday || Number.isNaN(hour) || Number.isNaN(minute)) return false;

  const weekdayToNum: Record<string, number> = {
    Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6,
  };
  const currentDayNum = weekdayToNum[weekday];
  if (currentDayNum === undefined) return false;

  // 2. Resolve config with defaults.
  const dayOffset = chapter.slipCutoffDayOffset ?? -1;
  const parsedTime = chapter.slipCutoffTimeOfDay
    ? parseHHMM(chapter.slipCutoffTimeOfDay)
    : null;
  const cutoffHour = parsedTime?.hour ?? T1_EVENING_ANCHOR_HOUR;
  const cutoffMinute = parsedTime?.minute ?? T1_EVENING_ANCHOR_MINUTE;

  const meetingDayNum = meetingDayToNumber(chapter.meetingDay);

  // 3. Determine the *upcoming* meeting day in chapter-local time.
  //    daysUntilMeeting === 0 means today IS the meeting day, in which case
  //    the upcoming meeting is today (regardless of whether we're past 23:59
  //    — that's not possible within a single day, so today is always the
  //    correct anchor when daysUntilMeeting === 0).
  //
  //    Once the meeting day ticks over to the next day (e.g. Thu 00:00 for
  //    a Wed meeting), daysUntilMeeting becomes 6 and the upcoming meeting
  //    is a week away — so the cutoff window for that future meeting hasn't
  //    started yet (unless dayOffset is large enough... but per the spec we
  //    only consider the upcoming meeting's window, not the prior one).
  const daysUntilMeeting = (meetingDayNum - currentDayNum + 7) % 7;

  // 4. Compute, in minute-of-week relative to `now`, the bounds of the
  //    upcoming meeting's cutoff window. We linearize around `now` so we
  //    don't have to deal with week-wrap.
  //
  //    "minutes until upcoming meeting END" = daysUntilMeeting * 1440 + (23*60+59 - nowMin)
  //    "minutes until upcoming meeting cutoff START" = same + dayOffset*1440 + (cutoffHM - 23:59)
  //      i.e. we shift back by (-dayOffset) days and adjust for time-of-day.
  //
  //    Equivalent and clearer formulation: express both bounds as
  //    "minutes from now" (can be negative if in the past).
  const nowMinOfDay = hour * 60 + minute;
  const meetingEndMinOfDay = 23 * 60 + 59;

  // Minutes from now to upcoming meeting's 23:59:59 (chapter-local).
  // Positive if upcoming meeting is in the future; can be 0 (right at 23:59).
  // If today is meeting day and now is past 23:59 (impossible, but
  // conceptually) this would be slightly negative.
  const minsToWindowEnd =
    daysUntilMeeting * MIN_PER_DAY + (meetingEndMinOfDay - nowMinOfDay);

  // Minutes from now to upcoming meeting's cutoff start (chapter-local).
  // dayOffset is non-positive, so this is ≤ minsToWindowEnd.
  const minsToWindowStart =
    minsToWindowEnd + dayOffset * MIN_PER_DAY + (cutoffHour * 60 + cutoffMinute - meetingEndMinOfDay);

  // We are inside the window iff start ≤ now ≤ end:
  //   minsToWindowStart ≤ 0 ≤ minsToWindowEnd
  return minsToWindowStart <= 0 && 0 <= minsToWindowEnd;
}

/**
 * Returns the UTC instant at which the chapter's *current* cutoff window
 * started, or `null` if `now` is not inside a window. Used by the scheduler
 * to dedupe cadence jobs against successful fetches that occurred since the
 * window opened ("once we have one successful SLIPS_AUDIT in this window,
 * stop creating more cadence jobs").
 *
 * Implementation note: we derive the start as `now + minsToWindowStart`
 * (signed minute offset). This is pure arithmetic on a UTC `Date`, so it's
 * DST-immune for the same reason `isInCutoffWindow` is: we never convert a
 * chapter-local wall-clock back to UTC ourselves.
 */
export function computeCutoffWindowStart(now: Date, chapter: ChapterScheduleInfo): Date | null {
  const fmt = new Intl.DateTimeFormat("en-GB", {
    timeZone: chapter.timezone,
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
  const parts: Record<string, string> = {};
  for (const p of fmt.formatToParts(now)) parts[p.type] = p.value;

  const hourRaw = parts.hour ?? "0";
  const hour = hourRaw === "24" ? 0 : parseInt(hourRaw, 10);
  const minute = parseInt(parts.minute ?? "0", 10);
  const weekday = parts.weekday;
  if (!weekday || Number.isNaN(hour) || Number.isNaN(minute)) return null;

  const weekdayToNum: Record<string, number> = {
    Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6,
  };
  const currentDayNum = weekdayToNum[weekday];
  if (currentDayNum === undefined) return null;

  const dayOffset = chapter.slipCutoffDayOffset ?? -1;
  const parsedTime = chapter.slipCutoffTimeOfDay
    ? parseHHMM(chapter.slipCutoffTimeOfDay)
    : null;
  const cutoffHour = parsedTime?.hour ?? T1_EVENING_ANCHOR_HOUR;
  const cutoffMinute = parsedTime?.minute ?? T1_EVENING_ANCHOR_MINUTE;

  const meetingDayNum = meetingDayToNumber(chapter.meetingDay);
  const daysUntilMeeting = (meetingDayNum - currentDayNum + 7) % 7;

  const nowMinOfDay = hour * 60 + minute;
  const meetingEndMinOfDay = 23 * 60 + 59;

  const minsToWindowEnd =
    daysUntilMeeting * MIN_PER_DAY + (meetingEndMinOfDay - nowMinOfDay);
  const minsToWindowStart =
    minsToWindowEnd + dayOffset * MIN_PER_DAY + (cutoffHour * 60 + cutoffMinute - meetingEndMinOfDay);

  // Not in window — no current window start to report.
  if (!(minsToWindowStart <= 0 && 0 <= minsToWindowEnd)) return null;

  return new Date(now.getTime() + minsToWindowStart * 60_000);
}
