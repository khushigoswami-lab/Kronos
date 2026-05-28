import { ColorStatus } from "@prisma/client";

export interface Threshold {
  minValue: number;
  maxValue: number | null;
  score: number;
  color: string;
}

export interface TotalScoreThreshold {
  minValue: number;
  maxValue: number | null;
  color: string;
  label: string;
}

export interface ScoringRule {
  metricName: string;
  thresholds: Threshold[];
  maxScore: number;
  measurementPeriod: "weekly" | "rolling_6_months";
  isActive: boolean;
}

export interface ScoringRulesConfig {
  attendance: ScoringRule;
  one_to_one: ScoringRule;
  ceu: ScoringRule;
  referral: ScoringRule;
  tyfcb: ScoringRule;
  visitor: ScoringRule;
  sponsor: ScoringRule;
  totalScore: {
    thresholds: TotalScoreThreshold[];
  };
}

export interface RawActivityInput {
  attendanceRate: number;
  attendanceCount: number;
  totalMeetings: number;
  referralsGiven: number;
  oneToOnes: number;
  weeksInPeriod: number;
  ceus: number;
  visitorsInvited: number;
  tyfcbValue: number;
  sponsorships: number;
}

export interface RollingData {
  visitorsInvited: number;
  tyfcbValue: number;
  sponsorships: number;
  monthsWithData: number;
}

export interface MetricScore {
  rawValue: number;
  score: number;
  maxScore: number;
  color: string;
  threshold: Threshold;
}

export interface MonthlyScoreResult {
  attendance: MetricScore & { rate: number };
  oneToOne: MetricScore & { perWeek: number };
  ceu: MetricScore & { perWeek: number };
  referral: MetricScore & { perWeek: number };
  tyfcb: MetricScore & { ratio: number };
  visitor: MetricScore & { count: number };
  sponsor: MetricScore & { count: number };
  totalScore: number;
  // Sum of meetingsInMonth across the rolling 6-month window. This is the real
  // denominator used to convert per-week rates into absolute counts in the UI.
  meetingsInPeriod: number;
  colorStatus: ColorStatus;
  totalScoreColor: string;
}

export interface CalculationContext {
  memberId: string;
  chapterId: string;
  targetMonth: string;
  membershipFee: number;
  rules: ScoringRulesConfig;
}

export const COLOR_STATUS_MAP: Record<string, ColorStatus> = {
  green: "GREEN",
  amber: "AMBER",
  red: "RED",
  grey: "GREY",
};

// ============================================
// Rolling 6-Month Metric Types
// ============================================

/**
 * Calculation mode for rolling metrics.
 * - optimistic: Assumes future attendance (used for Attendance)
 * - pessimistic: Only counts actual activities (used for OneToOne, CEU, Referrals)
 */
export type CalculationMode = "optimistic" | "pessimistic";

/**
 * Activity data for a single month in the rolling period.
 */
export interface MonthActivityData {
  month: string;
  isCurrentMonth: boolean;
  attendanceCount: number;
  totalMeetingsFromData: number;
  meetingsHeld: number;
  meetingsInMonth: number;
  oneToOnes: number;
  ceus: number;
  referralsGiven: number;
}

/**
 * Input for the unified rolling metric calculator.
 * Shared across all 4 TLR metrics (Attendance, OneToOne, CEU, Referrals).
 */
export interface RollingMetricInput {
  /** 6 months of activity data (oldest to newest) */
  monthlyData: MonthActivityData[];
  /** Total meetings in the 6-month period (optimistic count) */
  totalMeetingsInPeriod: number;
  /** Meetings held so far in current month */
  currentMonthMeetingsHeld: number;
  /** Total meetings in current month (optimistic) */
  currentMonthTotalMeetings: number;
}

/**
 * Output from the unified rolling metric calculator.
 */
export interface RollingMetricScore extends MetricScore {
  /** The rate used for threshold comparison (percentage for attendance, per-week for others) */
  rate: number;
  /** Sum of activities (numerator) */
  numerator: number;
  /** Total meetings in period (denominator) */
  denominator: number;
  /** Whether optimistic or pessimistic calculation was used */
  calculationMode: CalculationMode;
}
