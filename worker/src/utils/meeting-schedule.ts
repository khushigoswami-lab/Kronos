/**
 * Meeting-day-based scheduling utilities for BNI worker
 *
 * Scheduling logic:
 * - Default: 24 hours (run at midnight IST)
 * - T-3 days before ANY meeting: 6 hours
 * - T-2 days before ANY meeting: 4 hours
 * - T-1 day before ANY meeting: 2 hours
 *
 * This applies to every meeting in the month, not just the last one.
 */

// Local type definition mirroring Prisma MeetingDay enum
export type MeetingDay = "SUNDAY" | "MONDAY" | "TUESDAY" | "WEDNESDAY" | "THURSDAY" | "FRIDAY" | "SATURDAY";

/**
 * Convert MeetingDay to JavaScript day number (0 = Sunday, 6 = Saturday)
 */
export function meetingDayToNumber(meetingDay: MeetingDay): number {
  const dayMap: Record<MeetingDay, number> = {
    SUNDAY: 0,
    MONDAY: 1,
    TUESDAY: 2,
    WEDNESDAY: 3,
    THURSDAY: 4,
    FRIDAY: 5,
    SATURDAY: 6,
  };
  return dayMap[meetingDay];
}

/**
 * Information about a specific meeting day in a month
 */
export interface MeetingDayInfo {
  date: Date;
  weekNumber: number;      // 1-5 (meeting number within month)
  isLastMeeting: boolean;
}

/**
 * Scheduling phases based on proximity to the NEXT meeting
 * Each meeting gets the same treatment (T-3, T-2, T-1 ramp-up)
 */
export type SchedulingPhase =
  | "default"     // Normal: 24 hours (at midnight IST)
  | "t_minus_3"   // 3 days before meeting: 6 hours
  | "t_minus_2"   // 2 days before meeting: 4 hours
  | "t_minus_1"   // 1 day before meeting: 2 hours

/**
 * Frequency configuration for a scheduling phase
 */
export interface FrequencyConfig {
  intervalHours: number;
  jitterPercent: number;  // e.g., 10 = +/- 10%
}

/**
 * Default frequency configuration
 * Easily configurable - change these values to adjust scheduling
 */
export const DEFAULT_FREQUENCY_CONFIG: Record<SchedulingPhase, FrequencyConfig> = {
  default: { intervalHours: 12, jitterPercent: 10 },    // ~10.8-13.2 hours (twice daily)
  t_minus_3: { intervalHours: 6, jitterPercent: 10 },   // ~5.4-6.6 hours
  t_minus_2: { intervalHours: 4, jitterPercent: 10 },   // ~3.6-4.4 hours
  t_minus_1: { intervalHours: 2, jitterPercent: 10 },   // ~1.8-2.2 hours
};

/**
 * T-1 evening anchor — the guaranteed fetch window late on the day before
 * a meeting. Fires once per T-1 day in addition to the regular cadence so
 * a final pre-meeting Slips Audit always runs, regardless of earlier failures.
 *
 * These constants are the fallback defaults used by `isAtT1EveningAnchor`
 * when no per-chapter `SlipCutoffConfig` is supplied (and by other code that
 * still references the pre-R14 hardcoded behavior).
 */
export const T1_EVENING_ANCHOR_HOUR = 21;
export const T1_EVENING_ANCHOR_MINUTE = 30;

/**
 * Per-chapter slip-data cutoff config. When omitted, the T-1 21:30 default applies
 * (matching the pre-R14 hardcoded behavior).
 */
export interface SlipCutoffConfig {
  /** Days before meeting (non-positive). -1 = day before, 0 = meeting day. Range -7..0. */
  slipCutoffDayOffset?: number;
  /** 24-hour HH:MM in chapter timezone. */
  slipCutoffTimeOfDay?: string;
}

/**
 * Parse a 24-hour "HH:MM" string into hour + minute components.
 * Returns null on malformed input so callers can fall back to defaults.
 */
function parseHHMM(s: string): { hour: number; minute: number } | null {
  const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(s);
  if (!m) return null;
  return { hour: parseInt(m[1], 10), minute: parseInt(m[2], 10) };
}

/**
 * Returns true when "now" is on the chapter's slip-cutoff day (relative to
 * the next meeting, evaluated in the chapter's timezone) AND the local time
 * is at/after the configured cutoff time.
 *
 * With no `cutoffConfig` argument, behavior matches the pre-R14 hardcoded
 * defaults: T-1 day at/after 21:30 chapter-tz (the "evening anchor").
 *
 * With a `cutoffConfig` argument, `slipCutoffDayOffset` (non-positive) shifts
 * the cutoff day relative to the meeting (-1 = day before, 0 = meeting day),
 * and `slipCutoffTimeOfDay` ("HH:MM", 24-hour, chapter timezone) sets the
 * cutoff time. Malformed or missing fields fall back to the defaults above.
 *
 * Caller is responsible for de-duplicating fires (e.g. by querying for an
 * existing T1_EVENING_ANCHOR-typed job within the last ~20 hours).
 */
export function isAtT1EveningAnchor(
  now: Date,
  meetingDay: MeetingDay,
  timezone: string,
  cutoffConfig?: SlipCutoffConfig,
): boolean {
  // Format current instant in chapter timezone to extract weekday + hour + minute
  const fmt = new Intl.DateTimeFormat("en-GB", {
    timeZone: timezone,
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

  const meetingDayNum = meetingDayToNumber(meetingDay);
  const daysUntilMeeting = (meetingDayNum - currentDayNum + 7) % 7;

  // Day-of-cutoff: dayOffset is non-positive; cutoff fires on
  // meetingDate + dayOffset, i.e. daysUntilMeeting === -dayOffset.
  const dayOffset = cutoffConfig?.slipCutoffDayOffset ?? -1;
  if (daysUntilMeeting !== -dayOffset) return false;

  // Time-of-cutoff: fall back to legacy constants on missing or malformed input.
  const parsed = cutoffConfig?.slipCutoffTimeOfDay
    ? parseHHMM(cutoffConfig.slipCutoffTimeOfDay)
    : null;
  const anchorHour = parsed?.hour ?? T1_EVENING_ANCHOR_HOUR;
  const anchorMinute = parsed?.minute ?? T1_EVENING_ANCHOR_MINUTE;

  const nowMinutes = hour * 60 + minute;
  const anchorMinutes = anchorHour * 60 + anchorMinute;
  return nowMinutes >= anchorMinutes;
}

/**
 * Calculate all meeting days in a given month
 *
 * @param year - Year (e.g., 2026)
 * @param month - Month (1-12)
 * @param meetingDay - The day of the week meetings occur
 * @returns Array of meeting day information, sorted chronologically
 */
export function getMeetingDaysInMonth(
  year: number,
  month: number,
  meetingDay: MeetingDay
): MeetingDayInfo[] {
  const targetDayOfWeek = meetingDayToNumber(meetingDay);
  const meetings: MeetingDayInfo[] = [];

  // Start from first day of month
  const firstOfMonth = new Date(year, month - 1, 1);
  const lastOfMonth = new Date(year, month, 0);

  // Find the first occurrence of the meeting day
  let current = new Date(firstOfMonth);
  const firstDayOfWeek = current.getDay();
  let daysUntilMeeting = (targetDayOfWeek - firstDayOfWeek + 7) % 7;
  current.setDate(current.getDate() + daysUntilMeeting);

  // Collect all meeting days in the month
  let weekNumber = 1;
  while (current <= lastOfMonth) {
    meetings.push({
      date: new Date(current),
      weekNumber,
      isLastMeeting: false, // Will be set later
    });
    current.setDate(current.getDate() + 7);
    weekNumber++;
  }

  // Mark the last meeting
  if (meetings.length > 0) {
    meetings[meetings.length - 1].isLastMeeting = true;
  }

  return meetings;
}

/**
 * Get all meeting days across current and next month
 * This ensures we catch meetings at month boundaries
 */
export function getMeetingDaysInRange(
  now: Date,
  meetingDay: MeetingDay
): MeetingDayInfo[] {
  const currentYear = now.getFullYear();
  const currentMonth = now.getMonth() + 1;

  // Get current month meetings
  const currentMonthMeetings = getMeetingDaysInMonth(currentYear, currentMonth, meetingDay);

  // Get next month meetings (for boundary cases)
  let nextYear = currentYear;
  let nextMonth = currentMonth + 1;
  if (nextMonth > 12) {
    nextMonth = 1;
    nextYear++;
  }
  const nextMonthMeetings = getMeetingDaysInMonth(nextYear, nextMonth, meetingDay);

  return [...currentMonthMeetings, ...nextMonthMeetings];
}

/**
 * Calculate the difference in days between two dates
 */
function dateDiffInDays(date1: Date, date2: Date): number {
  const msPerDay = 24 * 60 * 60 * 1000;
  const utc1 = Date.UTC(date1.getFullYear(), date1.getMonth(), date1.getDate());
  const utc2 = Date.UTC(date2.getFullYear(), date2.getMonth(), date2.getDate());
  return Math.floor((utc2 - utc1) / msPerDay);
}

/**
 * Find the next upcoming meeting from the given date
 */
export function getNextMeeting(
  now: Date,
  meetings: MeetingDayInfo[]
): MeetingDayInfo | null {
  const today = new Date(now);
  today.setHours(0, 0, 0, 0);

  for (const meeting of meetings) {
    const meetingDate = new Date(meeting.date);
    meetingDate.setHours(0, 0, 0, 0);
    if (meetingDate >= today) {
      return meeting;
    }
  }

  return null;
}

/**
 * Determine the current scheduling phase based on proximity to the NEXT meeting
 *
 * @param now - Current date/time
 * @param meetings - Array of meeting day information (should include next month for boundary)
 * @returns The current scheduling phase
 */
export function getSchedulingPhase(
  now: Date,
  meetings: MeetingDayInfo[]
): SchedulingPhase {
  if (meetings.length === 0) {
    return "default";
  }

  const today = new Date(now);
  today.setHours(0, 0, 0, 0);

  // Find the next upcoming meeting
  const nextMeeting = getNextMeeting(now, meetings);

  if (!nextMeeting) {
    // No upcoming meetings found, use default
    return "default";
  }

  const daysUntilMeeting = dateDiffInDays(today, nextMeeting.date);

  // Determine phase based on days until the next meeting
  if (daysUntilMeeting <= 1) {
    // T-1: 1 day or less before meeting (includes meeting day itself)
    return "t_minus_1";
  }

  if (daysUntilMeeting <= 2) {
    // T-2: 2 days before meeting
    return "t_minus_2";
  }

  if (daysUntilMeeting <= 3) {
    // T-3: 3 days before meeting
    return "t_minus_3";
  }

  // More than 3 days until next meeting - use default 24h
  return "default";
}

/**
 * Get the frequency configuration for a given phase
 *
 * @param phase - The current scheduling phase
 * @param customConfig - Optional custom frequency overrides (JSON from database)
 * @returns Frequency configuration with interval and jitter
 */
export function getFrequencyForPhase(
  phase: SchedulingPhase,
  customConfig?: Record<string, FrequencyConfig> | null
): FrequencyConfig {
  // Check for custom override
  if (customConfig && customConfig[phase]) {
    return customConfig[phase];
  }

  // Return default
  return DEFAULT_FREQUENCY_CONFIG[phase];
}

/**
 * Calculate the next fetch time with randomized jitter
 *
 * @param intervalHours - Base interval in hours
 * @param jitterPercent - Randomization range (e.g., 10 = +/- 10%)
 * @returns Date object representing next scheduled fetch time
 */
export function calculateNextFetchTime(
  intervalHours: number,
  jitterPercent: number
): Date {
  const baseMs = intervalHours * 60 * 60 * 1000;
  const jitterRange = baseMs * (jitterPercent / 100);

  // Generate random jitter between -jitterRange and +jitterRange
  const jitter = (Math.random() * 2 - 1) * jitterRange;

  return new Date(Date.now() + baseMs + jitter);
}

/**
 * Calculate next fetch time aligned to midnight IST for default phase
 * For aggressive phases (T-3, T-2, T-1), use regular interval-based scheduling
 *
 * @param phase - Current scheduling phase
 * @param frequency - Frequency configuration
 * @param now - Current time
 * @returns Next scheduled fetch time
 */
export function calculateNextFetchTimeAligned(
  phase: SchedulingPhase,
  frequency: FrequencyConfig,
  now: Date
): Date {
  const intervalMs = frequency.intervalHours * 60 * 60 * 1000;
  let baseTime = new Date(now.getTime() + intervalMs);

  if (phase === "default") {
    // For default phase, schedule at midnight and noon IST (twice daily)
    // IST midnight = UTC 18:30 previous day
    // IST noon = UTC 6:30 same day

    // Calculate next midnight IST
    const midnight = new Date(now);
    midnight.setUTCHours(18, 30, 0, 0);
    if (midnight <= now) {
      midnight.setUTCDate(midnight.getUTCDate() + 1);
    }

    // Calculate next noon IST
    const noon = new Date(now);
    noon.setUTCHours(6, 30, 0, 0);
    if (noon <= now) {
      noon.setUTCDate(noon.getUTCDate() + 1);
    }

    // Get whichever is sooner
    baseTime = midnight < noon ? midnight : noon;
  }

  const jitterMs = intervalMs * (frequency.jitterPercent / 100);
  const jitter = (Math.random() * 2 - 1) * jitterMs;
  // Match shouldFetchNow's cadence lower bound, without allowing a past result.
  // The scheduler's chapter-aware cutoff cap remains the final authority.
  const minIntervalMs = Math.max(0, intervalMs * (1 - frequency.jitterPercent / 100));
  return new Date(Math.max(baseTime.getTime() + jitter, now.getTime() + minIntervalMs));
}

/**
 * Check if a fetch should run now based on last scheduled time and frequency
 *
 * @param lastScheduledAt - When the last scheduled fetch occurred
 * @param frequency - Current frequency configuration
 * @param now - Current time
 * @returns True if enough time has passed to run another fetch
 */
export function shouldFetchNow(
  lastScheduledAt: Date | null,
  frequency: FrequencyConfig,
  now: Date
): boolean {
  if (!lastScheduledAt) {
    return true;
  }

  // Use the minimum interval (with max jitter reduction) as the threshold
  const minIntervalMs = frequency.intervalHours * 60 * 60 * 1000 * (1 - frequency.jitterPercent / 100);
  const timeSinceLastMs = now.getTime() - lastScheduledAt.getTime();

  return timeSinceLastMs >= minIntervalMs;
}

/**
 * Get the most recent meeting day for a chapter (dynamic, not hardcoded)
 *
 * @param meetingDay - The chapter's meeting day
 * @param asOfDate - Reference date (defaults to today)
 * @returns Date of the most recent meeting day
 */
export function getMostRecentMeetingDay(
  meetingDay: MeetingDay,
  asOfDate: Date = new Date()
): Date {
  const today = new Date(asOfDate);
  const dayOfWeek = today.getDay();
  const targetDay = meetingDayToNumber(meetingDay);

  // Calculate days since the meeting day
  let daysSince = dayOfWeek - targetDay;
  if (daysSince < 0) {
    daysSince += 7;
  }

  const meetingDate = new Date(today);
  meetingDate.setDate(today.getDate() - daysSince);
  meetingDate.setHours(0, 0, 0, 0);

  return meetingDate;
}

/**
 * Returns the next upcoming occurrence of the chapter meeting day.
 * On the meeting day itself returns today; the day after returns next week.
 * Used by SLIPS_AUDIT to select the upcoming meeting on the BNI portal calendar.
 */
export function getNextMeetingDay(
  meetingDay: MeetingDay,
  asOfDate: Date = new Date()
): Date {
  const today = new Date(asOfDate);
  today.setHours(0, 0, 0, 0);
  const dayOfWeek = today.getDay();
  const targetDay = meetingDayToNumber(meetingDay);

  let daysUntil = targetDay - dayOfWeek;
  if (daysUntil < 0) {
    daysUntil += 7;
  }

  const meetingDate = new Date(today);
  meetingDate.setDate(today.getDate() + daysUntil);
  return meetingDate;
}

/** Full month names as rendered by the BNI jQuery UI datepicker header. */
export const DATEPICKER_MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

/**
 * Decide how to step the BNI Connect "Select Date" jQuery UI datepicker toward
 * the month containing `target`, given the month/year it is currently showing.
 *
 * The "Select Date" field is a READONLY jQuery UI datepicker, so the date can't
 * be typed — the calendar is opened and navigated month-by-month, then the day
 * is clicked. The calendar opens on the CURRENT month, so without this
 * navigation a meeting in an adjacent month (e.g. July 1 viewed from June) had
 * its bare day-number clicked on the wrong month → no Draft row → fetch failure.
 *
 * @returns "next"/"prev" — click that nav arrow; "done" — already on the target
 *          month; "unknown" — month label couldn't be parsed (caller should stop).
 */
export function datepickerNavStep(
  shownMonthName: string,
  shownYear: number,
  target: Date
): "next" | "prev" | "done" | "unknown" {
  // Match on the first three letters so both full ("July") and abbreviated
  // ("Jul") headers resolve — the BNI datepicker renders the short form.
  // The first three letters are unique across all twelve English months.
  const key = String(shownMonthName).trim().toLowerCase().slice(0, 3);
  const shownIdx =
    key.length === 3
      ? DATEPICKER_MONTHS.findIndex((m) => m.toLowerCase().slice(0, 3) === key)
      : -1;
  if (shownIdx < 0 || !Number.isFinite(shownYear)) return "unknown";

  const shownAbs = shownYear * 12 + shownIdx;
  const targetAbs = target.getFullYear() * 12 + target.getMonth();
  if (targetAbs === shownAbs) return "done";
  return targetAbs > shownAbs ? "next" : "prev";
}

/**
 * Format a Date for logging purposes
 */
export function formatDateForLog(date: Date): string {
  return date.toISOString().split("T")[0];
}

/**
 * Get scheduling information for debugging/logging
 */
export function getSchedulingDebugInfo(
  now: Date,
  meetingDay: MeetingDay
): {
  currentMonth: string;
  meetingDays: string[];
  nextMeeting: string | null;
  daysUntilNextMeeting: number | null;
  currentPhase: SchedulingPhase;
  frequency: FrequencyConfig;
  nextFetchEstimate: string;
} {
  const year = now.getFullYear();
  const month = now.getMonth() + 1;
  const meetings = getMeetingDaysInRange(now, meetingDay);
  const phase = getSchedulingPhase(now, meetings);
  const frequency = getFrequencyForPhase(phase);
  const nextFetch = calculateNextFetchTimeAligned(phase, frequency, now);
  const nextMeeting = getNextMeeting(now, meetings);

  const today = new Date(now);
  today.setHours(0, 0, 0, 0);

  return {
    currentMonth: `${year}-${String(month).padStart(2, "0")}`,
    meetingDays: meetings.slice(0, 8).map(m => formatDateForLog(m.date)), // Show up to 8 meetings
    nextMeeting: nextMeeting ? formatDateForLog(nextMeeting.date) : null,
    daysUntilNextMeeting: nextMeeting ? dateDiffInDays(today, nextMeeting.date) : null,
    currentPhase: phase,
    frequency,
    nextFetchEstimate: nextFetch.toISOString(),
  };
}
