import { ScoringRule, MetricScore } from "../types";
import { findThresholdScore, findMatchingThreshold } from "../thresholds";

export interface OneToOneInput {
  oneToOnes: number;
  weeksInPeriod: number;
}

export interface OneToOneScore extends MetricScore {
  perWeek: number;
}

/**
 * Calculate 1-2-1 (one-to-one meetings) score.
 *
 * Thresholds (default):
 * - >= 1.0 per week = 20 points (Green)
 * - >= 0.75 per week = 15 points (Light Green)
 * - >= 0.5 per week = 10 points (Yellow)
 * - >= 0.25 per week = 5 points (Orange)
 * - < 0.25 per week = 0 points (Red)
 */
export function calculateOneToOneScore(
  input: OneToOneInput,
  rule: ScoringRule
): OneToOneScore {
  // Calculate per-week average
  const perWeek =
    input.weeksInPeriod > 0 ? input.oneToOnes / input.weeksInPeriod : 0;

  const score = findThresholdScore(perWeek, rule.thresholds);
  const threshold = findMatchingThreshold(perWeek, rule.thresholds);

  return {
    rawValue: input.oneToOnes,
    perWeek: Math.round(perWeek * 100) / 100, // Round to 2 decimal places
    score,
    maxScore: rule.maxScore,
    color: threshold.color,
    threshold,
  };
}
