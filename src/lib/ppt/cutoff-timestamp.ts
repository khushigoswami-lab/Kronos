/**
 * PPT-side cutoff-timestamp helper for R14 deterministic slip data filtering.
 *
 * This is the counterpart to the worker's `cutoff-window.ts`. The worker
 * answers a yes/no question ("are we inside the cutoff window right now?");
 * the PPT pipeline needs the actual instant at which the cutoff fires so
 * data reads can be filtered with `importedAt < cutoffTimestamp` and
 * decks render deterministically for a given meeting.
 *
 *   cutoffTimestamp = meetingDate + slipCutoffDayOffset days, at slipCutoffTimeOfDay
 *                     (interpreted in the chapter's timezone)
 *
 * With Kronos defaults (`dayOffset = -1`, `time = "21:30"`), the cutoff for
 * a Wednesday 2026-05-13 meeting in Asia/Kolkata is 2026-05-12 21:30 IST,
 * which is 2026-05-12T16:00:00Z.
 *
 * Implementation approach
 * -----------------------
 * The hard part is constructing a UTC `Date` whose chapter-local wall-clock
 * is a specific (year, month, day, hour, minute). `Intl.DateTimeFormat`
 * gives us the reverse — chapter-local clock from a UTC instant — so we
 * use the "inverse-format" trick:
 *
 *   1. Guess the UTC instant by treating the chapter-local wall-clock as
 *      if it were UTC (`Date.UTC(...)`).
 *   2. Format that guess BACK in the chapter timezone; the difference
 *      between the formatted wall-clock and our target wall-clock IS the
 *      tz offset at that instant.
 *   3. Subtract the offset and return the corrected UTC instant.
 *
 * Because the offset is evaluated AT THE TARGET INSTANT (via Intl), this
 * is DST-correct: NY chapters spanning a spring-forward boundary get the
 * right EDT/EST offset for their cutoff moment.
 *
 * Pure function: no DB access, no clock reads, no third-party libraries.
 * Mirrors the math in `worker/src/utils/cutoff-window.ts` but never
 * imports from `worker/` (separate workspace).
 */

import { MeetingDay } from "@prisma/client";

/**
 * Subset of chapter config needed to compute a cutoff timestamp.
 * Mirrors the fields on the Prisma Chapter row.
 */
export interface ChapterCutoffConfig {
  /** Chapter meeting day (Prisma enum). */
  meetingDay: MeetingDay;
  /** IANA timezone name (e.g. "Asia/Kolkata"). */
  timezone: string;
  /** Days before meeting (-7..0). Default -1 (T-1). */
  slipCutoffDayOffset?: number;
  /** 24-hour "HH:MM" in chapter timezone. Default "21:30". */
  slipCutoffTimeOfDay?: string;
}

/**
 * Defaults matching the pre-R14 hardcoded T-1 21:30 evening anchor.
 * Kept consistent with the worker's `T1_EVENING_ANCHOR_HOUR/MINUTE`.
 */
const DEFAULT_DAY_OFFSET = -1;
const DEFAULT_CUTOFF_HOUR = 21;
const DEFAULT_CUTOFF_MINUTE = 30;

const WEEKDAY_TO_NUM: Record<string, number> = {
  Sun: 0,
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
};

const MEETING_DAY_TO_NUM: Record<MeetingDay, number> = {
  SUNDAY: 0,
  MONDAY: 1,
  TUESDAY: 2,
  WEDNESDAY: 3,
  THURSDAY: 4,
  FRIDAY: 5,
  SATURDAY: 6,
};

const NUM_TO_MEETING_DAY: Record<number, MeetingDay> = {
  0: "SUNDAY",
  1: "MONDAY",
  2: "TUESDAY",
  3: "WEDNESDAY",
  4: "THURSDAY",
  5: "FRIDAY",
  6: "SATURDAY",
};

/** Parse "HH:MM" 24-hour. Returns null on malformed input. */
function parseHHMM(s: string): { hour: number; minute: number } | null {
  const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(s);
  if (!m) return null;
  return { hour: parseInt(m[1], 10), minute: parseInt(m[2], 10) };
}

/**
 * Extract chapter-local year/month/day/hour/minute/weekday from a UTC Date.
 * Uses `Intl.DateTimeFormat` with the chapter timezone.
 */
function extractChapterLocalParts(
  instant: Date,
  timezone: string,
): {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  weekday: string;
} {
  const fmt = new Intl.DateTimeFormat("en-GB", {
    timeZone: timezone,
    weekday: "short",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
  const parts: Record<string, string> = {};
  for (const p of fmt.formatToParts(instant)) parts[p.type] = p.value;

  const hourRaw = parts.hour ?? "0";
  // Intl with hour12:false can emit "24" for midnight on some runtimes — normalize.
  const hour = hourRaw === "24" ? 0 : parseInt(hourRaw, 10);

  return {
    year: parseInt(parts.year ?? "0", 10),
    month: parseInt(parts.month ?? "0", 10),
    day: parseInt(parts.day ?? "0", 10),
    hour,
    minute: parseInt(parts.minute ?? "0", 10),
    weekday: parts.weekday ?? "",
  };
}

/**
 * Convert a chapter-local wall-clock instant (year, month, day, hour, minute)
 * to the equivalent UTC `Date`, handling DST correctly.
 *
 * Uses the inverse-format trick: guess the UTC instant by treating the
 * wall-clock as UTC, format that guess back in the target timezone, and
 * subtract the offset implied by the difference.
 *
 * DST note: a single iteration of the trick is wrong near a DST boundary,
 * because the offset at the *first guess* can differ from the offset at the
 * *corrected guess* (the corrected instant may have crossed the DST line).
 * We therefore iterate twice: the second iteration re-evaluates the offset
 * at the corrected instant and converges, since each subsequent iteration
 * is at most one DST step (~1h) away and timezone offsets are piecewise-
 * constant within a day. Two iterations are sufficient for every IANA tz.
 */
function chapterLocalToUtc(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  timezone: string,
): Date {
  const targetMs = Date.UTC(year, month - 1, day, hour, minute);

  // Iterate the inverse-format trick. Each iteration corrects the offset
  // using the *current* candidate instant; convergence happens in ≤2 steps.
  let candidate = new Date(targetMs);
  for (let i = 0; i < 2; i++) {
    const parts = extractChapterLocalParts(candidate, timezone);
    const observedMs = Date.UTC(
      parts.year,
      parts.month - 1,
      parts.day,
      parts.hour,
      parts.minute,
    );
    // offset = observed - candidate. We want candidate' such that
    // format(candidate') == target → candidate' = target - offset.
    const offset = observedMs - candidate.getTime();
    candidate = new Date(targetMs - offset);
  }
  return candidate;
}

/**
 * Returns the UTC instant at which the chapter's slip-data cutoff fires for a
 * given meeting date. Reads filtered to `importedAt < this instant` are
 * deterministic for the deck rendered for that meeting.
 *
 * `meetingDate` is interpreted as a chapter-local calendar date — typically a
 * Date with hours=0 (e.g. `new Date("2026-05-13")`). The function discards
 * any time-of-day on `meetingDate` and uses the chapter's meetingDay weekday
 * to validate.
 *
 * Semantics:
 *   cutoff = meetingDate + slipCutoffDayOffset days, at slipCutoffTimeOfDay
 *            (interpreted in chapter timezone)
 *
 * With defaults (`dayOffset=-1, time="21:30"`) for a Wednesday meeting in
 * Asia/Kolkata, meeting 2026-05-13 → cutoff is 2026-05-12 21:30 IST =
 * 2026-05-12T16:00:00Z.
 *
 * Throws if `meetingDate`'s weekday in chapter timezone does not match
 * `chapter.meetingDay` (defensive guard against callers passing the wrong
 * date).
 *
 * Pure: no DB access, no `Date.now()` reads.
 */
export function computeCutoffTimestamp(
  meetingDate: Date,
  chapter: ChapterCutoffConfig,
): Date {
  // 1. Resolve config with defaults. Malformed time falls back to default.
  const dayOffset = chapter.slipCutoffDayOffset ?? DEFAULT_DAY_OFFSET;
  const parsedTime = chapter.slipCutoffTimeOfDay
    ? parseHHMM(chapter.slipCutoffTimeOfDay)
    : null;
  const cutoffHour = parsedTime?.hour ?? DEFAULT_CUTOFF_HOUR;
  const cutoffMinute = parsedTime?.minute ?? DEFAULT_CUTOFF_MINUTE;

  // 2. Extract the chapter-local calendar date + weekday from meetingDate.
  //    We use chapter-local extraction (not UTC getters) so a Date with
  //    hours=0 created in some other tz still resolves to the intended
  //    chapter-local day. Time-of-day on `meetingDate` is discarded.
  const localParts = extractChapterLocalParts(meetingDate, chapter.timezone);

  // 3. Validate the weekday matches the chapter's meetingDay.
  const actualWeekdayNum = WEEKDAY_TO_NUM[localParts.weekday];
  const expectedWeekdayNum = MEETING_DAY_TO_NUM[chapter.meetingDay];
  if (
    actualWeekdayNum === undefined ||
    actualWeekdayNum !== expectedWeekdayNum
  ) {
    const actualName =
      actualWeekdayNum !== undefined
        ? NUM_TO_MEETING_DAY[actualWeekdayNum]
        : localParts.weekday || "unknown";
    throw new Error(
      `meetingDate weekday (${actualName}) does not match chapter meetingDay (${chapter.meetingDay}) ` +
        `when interpreted in timezone ${chapter.timezone}. ` +
        `Pass the actual meeting date, not a random calendar date.`,
    );
  }

  // 4. Compute the chapter-local calendar date of meetingDate + dayOffset days.
  //    We use Date.UTC arithmetic on (year, month, day+dayOffset) to roll
  //    month/year boundaries safely — this is just calendar math, not tz
  //    math, so UTC is fine.
  const shifted = new Date(
    Date.UTC(localParts.year, localParts.month - 1, localParts.day + dayOffset),
  );
  const shiftedYear = shifted.getUTCFullYear();
  const shiftedMonth = shifted.getUTCMonth() + 1;
  const shiftedDay = shifted.getUTCDate();

  // 5. Construct the UTC instant whose chapter-tz wall-clock is
  //    (shiftedYear, shiftedMonth, shiftedDay, cutoffHour, cutoffMinute).
  return chapterLocalToUtc(
    shiftedYear,
    shiftedMonth,
    shiftedDay,
    cutoffHour,
    cutoffMinute,
    chapter.timezone,
  );
}
