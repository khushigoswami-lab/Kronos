import { ScoringRule, MetricScore } from "../types";
import { findThresholdScore, findMatchingThreshold } from "../thresholds";

export interface ReferralInput {
  referralsGiven: number;
  weeksInPeriod: number;
}

export interface ReferralScore extends MetricScore {
  perWeek: number;
}

/**
 * Calculate referrals given score.
 *
 * Thresholds (default):
 * - >= 1.25 per week = 25 points (Green)
 * - >= 1.0 per week = 20 points (Light Green)
 * - >= 0.75 per week = 15 points (Yellow)
 * - >= 0.5 per week = 10 points (Light Orange)
 * - >= 0.25 per week = 5 points (Orange)
 * - < 0.25 per week = 0 points (Red)
 */
export function calculateReferralScore(
  input: ReferralInput,
  rule: ScoringRule
): ReferralScore {
  // Calculate per-week average
  const perWeek =
    input.weeksInPeriod > 0 ? input.referralsGiven / input.weeksInPeriod : 0;

  const score = findThresholdScore(perWeek, rule.thresholds);
  const threshold = findMatchingThreshold(perWeek, rule.thresholds);

  return {
    rawValue: input.referralsGiven,
    perWeek: Math.round(perWeek * 100) / 100, // Round to 2 decimal places
    score,
    maxScore: rule.maxScore,
    color: threshold.color,
    threshold,
  };
}
