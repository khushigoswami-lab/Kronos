import {
  ScoringRule,
  RollingMetricInput,
  RollingMetricScore,
  CalculationMode,
  MonthActivityData,
} from "../types";
import { findThresholdScore, findMatchingThreshold } from "../thresholds";

/**
 * The 4 TLR metrics that use the unified rolling calculator.
 */
export type MetricType = "attendance" | "oneToOne" | "ceu" | "referral";

/**
 * Configuration for each metric type.
 */
interface MetricConfig {
  mode: CalculationMode;
  activityField: keyof MonthActivityData;
  outputType: "percentage" | "perWeek";
}

/**
 * Metric configurations determine how each metric calculates its numerator.
 *
 * - attendance: Uses optimistic mode (assumes future attendance)
 * - others: Use pessimistic mode (only count actual activities)
 */
const METRIC_CONFIGS: Record<MetricType, MetricConfig> = {
  attendance: {
    mode: "optimistic",
    activityField: "attendanceCount",
    outputType: "percentage",
  },
  oneToOne: {
    mode: "pessimistic",
    activityField: "oneToOnes",
    outputType: "perWeek",
  },
  ceu: {
    mode: "pessimistic",
    activityField: "ceus",
    outputType: "perWeek",
  },
  referral: {
    mode: "pessimistic",
    activityField: "referralsGiven",
    outputType: "perWeek",
  },
};

/**
 * Calculate the denominator (total meetings in 6-month rolling period).
 * Uses HYBRID approach:
 * - Past months: actual totalMeetings from PALMS data (handles mid-period joiners)
 * - Current month: calendar-based optimistic count (for projection)
 */
export function calculateRollingDenominator(input: RollingMetricInput): number {
  let total = 0;

  for (const monthData of input.monthlyData) {
    if (monthData.isCurrentMonth) {
      // Current month: use calendar-based optimistic count
      total += input.currentMonthTotalMeetings;
    } else {
      // Past months: use actual PALMS totalMeetings
      total += monthData.totalMeetingsFromData;
    }
  }

  return total;
}

/**
 * Calculate the numerator based on calculation mode.
 *
 * Optimistic (attendance only):
 *   Sum of actual activities from past 5 months
 *   + Current month actual
 *   + Remaining meetings in current month (assumed attended)
 *
 * Pessimistic (oneToOne, ceu, referral):
 *   Sum of actual activities across all 6 months
 */
export function calculateRollingNumerator(
  input: RollingMetricInput,
  metricType: MetricType
): number {
  const config = METRIC_CONFIGS[metricType];
  const activityField = config.activityField;

  if (config.mode === "optimistic") {
    // Optimistic: Sum past months' activities + current month with remaining assumed
    let total = 0;

    for (const monthData of input.monthlyData) {
      const activityValue = Number(monthData[activityField]) || 0;

      if (monthData.isCurrentMonth) {
        // Current month: actual attendance + remaining meetings assumed attended
        const remainingMeetings = Math.max(
          0,
          input.currentMonthTotalMeetings - input.currentMonthMeetingsHeld
        );
        total += activityValue + remainingMeetings;
      } else {
        // Past months: just the actual count
        total += activityValue;
      }
    }

    return total;
  } else {
    // Pessimistic: sum actual activities across all 6 months
    return input.monthlyData.reduce((sum, monthData) => {
      return sum + (Number(monthData[activityField]) || 0);
    }, 0);
  }
}

/**
 * Unified function to calculate any of the 4 rolling metrics.
 * All share the same denominator logic; numerator differs by mode.
 *
 * @param input - Shared rolling metric input with 6 months of data
 * @param metricType - Which metric to calculate (attendance, oneToOne, ceu, referral)
 * @param rule - The scoring rule with thresholds for this metric
 * @returns The calculated score with rate, numerator, denominator, and color
 */
export function calculateRollingMetricScore(
  input: RollingMetricInput,
  metricType: MetricType,
  rule: ScoringRule
): RollingMetricScore {
  const config = METRIC_CONFIGS[metricType];

  const numerator = calculateRollingNumerator(input, metricType);
  const denominator = calculateRollingDenominator(input);

  // Calculate rate based on output type
  let rate: number;
  if (config.outputType === "percentage") {
    // Attendance: percentage rate (0-100)
    rate = denominator > 0 ? (numerator / denominator) * 100 : 0;
    rate = Math.min(100, Math.max(0, rate));
  } else {
    // Per-week rate for other metrics
    rate = denominator > 0 ? numerator / denominator : 0;
  }

  // Round to 2 decimal places
  rate = Math.round(rate * 100) / 100;

  const score = findThresholdScore(rate, rule.thresholds);
  const threshold = findMatchingThreshold(rate, rule.thresholds);

  return {
    rawValue: numerator,
    rate,
    numerator,
    denominator,
    calculationMode: config.mode,
    score,
    maxScore: rule.maxScore,
    color: threshold.color,
    threshold,
  };
}

/**
 * Get the calculation mode for a metric type.
 */
export function getMetricMode(metricType: MetricType): CalculationMode {
  return METRIC_CONFIGS[metricType].mode;
}

/**
 * Get the output type for a metric type.
 */
export function getMetricOutputType(
  metricType: MetricType
): "percentage" | "perWeek" {
  return METRIC_CONFIGS[metricType].outputType;
}
