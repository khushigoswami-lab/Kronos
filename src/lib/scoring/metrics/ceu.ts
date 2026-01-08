import { ScoringRule, MetricScore } from "../types";
import { findThresholdScore, findMatchingThreshold } from "../thresholds";

export interface CEUInput {
  ceus: number;
  weeksInPeriod: number;
}

export interface CEUScore extends MetricScore {
  perWeek: number;
}

/**
 * Calculate CEU (Continuing Education Units) score.
 *
 * Thresholds (default):
 * - > 0.5 per week = 10 points (Green)
 * - > 0 per week = 5 points (Yellow)
 * - = 0 = 0 points (Red)
 */
export function calculateCEUScore(
  input: CEUInput,
  rule: ScoringRule
): CEUScore {
  // Calculate per-week average
  const perWeek =
    input.weeksInPeriod > 0 ? input.ceus / input.weeksInPeriod : 0;

  const score = findThresholdScore(perWeek, rule.thresholds);
  const threshold = findMatchingThreshold(perWeek, rule.thresholds);

  return {
    rawValue: input.ceus,
    perWeek: Math.round(perWeek * 100) / 100, // Round to 2 decimal places
    score,
    maxScore: rule.maxScore,
    color: threshold.color,
    threshold,
  };
}
