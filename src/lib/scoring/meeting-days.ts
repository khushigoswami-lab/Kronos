// Local type definition that mirrors the Prisma MeetingDay enum
// This allows the code to compile even when Prisma client hasn't been regenerated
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
 * Count occurrences of a specific weekday between two dates (inclusive)
 * @param startDate - Start of the period
 * @param endDate - End of the period (inclusive)
 * @param dayOfWeek - Day of week (0 = Sunday, 6 = Saturday)
 */
export function countWeekdaysInRange(
  startDate: Date,
  endDate: Date,
  dayOfWeek: number
): number {
  // Normalize dates to start of day
  const start = new Date(startDate);
  start.setHours(0, 0, 0, 0);

  const end = new Date(endDate);
  end.setHours(0, 0, 0, 0);

  if (start > end) {
    return 0;
  }

  // Find the first occurrence of the target day on or after start
  let firstOccurrence = new Date(start);
  const startDayOfWeek = firstOccurrence.getDay();
  const daysUntilTarget = (dayOfWeek - startDayOfWeek + 7) % 7;
  firstOccurrence.setDate(firstOccurrence.getDate() + daysUntilTarget);

  // If first occurrence is after end, return 0
  if (firstOccurrence > end) {
    return 0;
  }

  // Calculate number of weeks between first and last occurrence
  const msPerDay = 24 * 60 * 60 * 1000;
  const daysBetween = Math.floor((end.getTime() - firstOccurrence.getTime()) / msPerDay);
  const fullWeeks = Math.floor(daysBetween / 7);

  return fullWeeks + 1; // +1 for the first occurrence
}

/**
 * Compute the date of the Nth meeting day in a given month.
 * E.g., computeNthMeetingDayOfMonth("2026-05", 1, "WEDNESDAY") → May 6, 2026.
 *
 * Returns null if the month doesn't have an Nth occurrence of the meeting day
 * (e.g., asking for the 5th Wednesday in a month that has only 4).
 *
 * Used by the slipsDraft date-aware safety net: PALMS covers a slip's meeting
 * once palmsTotalMeetings has reached or exceeded the meeting at slipDate.
 */
export function computeNthMeetingDayOfMonth(
  month: string,
  n: number,
  meetingDay: MeetingDay
): Date | null {
  if (n <= 0) return null;
  const { start, end } = getMonthDateRange(month);
  const targetDow = meetingDayToNumber(meetingDay);

  const firstOccurrence = new Date(start);
  const startDow = firstOccurrence.getDay();
  const daysUntilTarget = (targetDow - startDow + 7) % 7;
  firstOccurrence.setDate(firstOccurrence.getDate() + daysUntilTarget);

  if (firstOccurrence > end) return null;

  const nthOccurrence = new Date(firstOccurrence);
  nthOccurrence.setDate(nthOccurrence.getDate() + (n - 1) * 7);

  if (nthOccurrence > end) return null;
  return nthOccurrence;
}

/**
 * Get the start and end dates for a month string (e.g., "2025-01")
 */
export function getMonthDateRange(month: string): { start: Date; end: Date } {
  const [year, monthNum] = month.split("-").map(Number);
  const start = new Date(year, monthNum - 1, 1); // First day of month
  const end = new Date(year, monthNum, 0); // Last day of month
  return { start, end };
}

/**
 * Calculate the number of meeting days in a month for optimistic scoring (attendance).
 * Assumes member will attend all remaining meetings in the month.
 *
 * @param month - Month string in "YYYY-MM" format
 * @param meetingDay - The chapter's meeting day
 * @returns Total meeting days in the entire month
 */
export function getOptimisticMeetingCount(
  month: string,
  meetingDay: MeetingDay
): number {
  const { start, end } = getMonthDateRange(month);
  const dayNumber = meetingDayToNumber(meetingDay);
  return countWeekdaysInRange(start, end, dayNumber);
}

/**
 * Calculate the number of meeting days in a month for pessimistic scoring (other metrics).
 * Only counts meetings up to and including today (or end of month if in the past).
 *
 * @param month - Month string in "YYYY-MM" format
 * @param meetingDay - The chapter's meeting day
 * @param asOfDate - The reference date (defaults to today)
 * @returns Meeting days from start of month to asOfDate (or end of month if earlier)
 */
export function getPessimisticMeetingCount(
  month: string,
  meetingDay: MeetingDay,
  asOfDate: Date = new Date()
): number {
  const { start, end } = getMonthDateRange(month);
  const dayNumber = meetingDayToNumber(meetingDay);

  // Use the earlier of asOfDate or month end
  const effectiveEnd = asOfDate < end ? asOfDate : end;

  return countWeekdaysInRange(start, effectiveEnd, dayNumber);
}

/**
 * Get both optimistic and pessimistic meeting counts for a month.
 * Useful for calculating scores with different assumptions.
 *
 * @param month - Month string in "YYYY-MM" format
 * @param meetingDay - The chapter's meeting day
 * @param asOfDate - The reference date for pessimistic count (defaults to today)
 */
export function getMeetingCounts(
  month: string,
  meetingDay: MeetingDay,
  asOfDate: Date = new Date()
): {
  optimistic: number;
  pessimistic: number;
  isCurrentMonth: boolean;
} {
  const { start, end } = getMonthDateRange(month);
  const today = new Date(asOfDate);
  today.setHours(0, 0, 0, 0);

  const monthStart = new Date(start);
  monthStart.setHours(0, 0, 0, 0);

  const monthEnd = new Date(end);
  monthEnd.setHours(0, 0, 0, 0);

  const isCurrentMonth = today >= monthStart && today <= monthEnd;

  return {
    optimistic: getOptimisticMeetingCount(month, meetingDay),
    pessimistic: getPessimisticMeetingCount(month, meetingDay, asOfDate),
    isCurrentMonth,
  };
}

/**
 * Calculate meetings for rolling 6-month period.
 * Uses pessimistic counting (up to today or month end).
 *
 * @param months - Array of month strings in "YYYY-MM" format
 * @param meetingDay - The chapter's meeting day
 * @param asOfDate - The reference date (defaults to today)
 */
export function getRolling6MonthMeetingCount(
  months: string[],
  meetingDay: MeetingDay,
  asOfDate: Date = new Date()
): number {
  return months.reduce((total, month) => {
    return total + getPessimisticMeetingCount(month, meetingDay, asOfDate);
  }, 0);
}

/**
 * Calculate total meetings in a 6-month rolling period using OPTIMISTIC counting.
 * Counts all meetings in each month (including future meetings in current month).
 *
 * @param months - Array of month strings in "YYYY-MM" format (should be 6 months)
 * @param meetingDay - The chapter's meeting day
 * @returns Total meeting count across all 6 months
 */
export function getRolling6MonthOptimisticMeetingCount(
  months: string[],
  meetingDay: MeetingDay
): number {
  return months.reduce((total, month) => {
    return total + getOptimisticMeetingCount(month, meetingDay);
  }, 0);
}

/**
 * Per-month meeting data for the rolling period.
 */
export interface MonthMeetingData {
  month: string;
  isCurrentMonth: boolean;
  optimisticMeetings: number;
  meetingsHeldSoFar: number;
}

/**
 * Get comprehensive meeting data for a 6-month rolling period.
 * Returns both total optimistic count and per-month breakdown.
 *
 * @param months - Array of month strings (oldest to newest)
 * @param meetingDay - The chapter's meeting day
 * @param asOfDate - Reference date for determining current month
 */
export function getRolling6MonthMeetingData(
  months: string[],
  meetingDay: MeetingDay,
  asOfDate: Date = new Date()
): {
  totalOptimisticMeetings: number;
  perMonthData: MonthMeetingData[];
} {
  const today = new Date(asOfDate);
  today.setHours(0, 0, 0, 0);

  const perMonthData: MonthMeetingData[] = months.map((month) => {
    const { start, end } = getMonthDateRange(month);
    const monthStart = new Date(start);
    const monthEnd = new Date(end);
    monthStart.setHours(0, 0, 0, 0);
    monthEnd.setHours(0, 0, 0, 0);

    const isCurrentMonth = today >= monthStart && today <= monthEnd;
    const optimisticMeetings = getOptimisticMeetingCount(month, meetingDay);
    const meetingsHeldSoFar = getPessimisticMeetingCount(month, meetingDay, asOfDate);

    return {
      month,
      isCurrentMonth,
      optimisticMeetings,
      meetingsHeldSoFar,
    };
  });

  return {
    totalOptimisticMeetings: perMonthData.reduce(
      (sum, m) => sum + m.optimisticMeetings,
      0
    ),
    perMonthData,
  };
}
