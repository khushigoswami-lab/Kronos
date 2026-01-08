import { ScoringRule, MetricScore } from "../types";
import { findThresholdScore, findMatchingThreshold } from "../thresholds";

export interface AttendanceInput {
  attendanceRate: number; // 0-100 percentage (from raw data)
  attendanceCount?: number; // meetings attended so far
  totalMeetingsInPeriod?: number; // total meetings in the raw data period
  optimisticTotalMeetings?: number; // total meetings in month (optimistic)
}

export interface AttendanceScore extends MetricScore {
  rate: number;
}

/**
 * Calculate attendance score.
 *
 * Uses optimistic calculation when attendance count and meeting counts are provided:
 * - Assumes member will attend all remaining meetings in the month
 * - Optimistic rate = (attended + remaining) / totalMeetingsInMonth * 100
 *
 * Falls back to using the raw attendance rate if counts are not available.
 *
 * Thresholds (default):
 * - >= 96% = 10 points (Green)
 * - >= 88% = 5 points (Amber)
 * - < 88% = 0 points (Red)
 */
export function calculateAttendanceScore(
  input: AttendanceInput,
  rule: ScoringRule
): AttendanceScore {
  let rate: number;

  // Use optimistic calculation if we have the necessary data
  if (
    input.attendanceCount !== undefined &&
    input.optimisticTotalMeetings !== undefined &&
    input.optimisticTotalMeetings > 0
  ) {
    // Calculate how many meetings remain after those already tracked
    // The raw data shows attendance up to a certain point
    // We assume member will attend all remaining meetings
    const meetingsAttended = input.attendanceCount;
    const totalMeetingsInMonth = input.optimisticTotalMeetings;

    // Optimistic: assume 100% attendance for remaining meetings
    // The remaining meetings = totalMeetingsInMonth - meetings tracked in raw data
    const meetingsTracked = input.totalMeetingsInPeriod || meetingsAttended;
    const remainingMeetings = Math.max(0, totalMeetingsInMonth - meetingsTracked);

    // Optimistic attendance = attended + remaining untracked (assumed present)
    const optimisticAttended = meetingsAttended + remainingMeetings;
    rate = (optimisticAttended / totalMeetingsInMonth) * 100;
  } else {
    // Fall back to the rate from raw data
    rate = input.attendanceRate;
  }

  rate = Math.min(100, Math.max(0, rate));
  const score = findThresholdScore(rate, rule.thresholds);
  const threshold = findMatchingThreshold(rate, rule.thresholds);

  return {
    rawValue: rate,
    rate,
    score,
    maxScore: rule.maxScore,
    color: threshold.color,
    threshold,
  };
}
