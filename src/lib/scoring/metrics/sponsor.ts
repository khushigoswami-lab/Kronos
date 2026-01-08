import { ScoringRule, MetricScore } from "../types";
import { findThresholdScore, findMatchingThreshold } from "../thresholds";

export interface SponsorInput {
  sponsorships: number; // Total sponsorships over rolling 6 months
}

export interface SponsorScore extends MetricScore {
  count: number;
}

/**
 * Calculate sponsorships score.
 *
 * This is a cumulative 6-month count.
 *
 * Thresholds (default):
 * - >= 1 = 5 points (Green)
 * - = 0 = 0 points (Red)
 */
export function calculateSponsorScore(
  input: SponsorInput,
  rule: ScoringRule
): SponsorScore {
  const count = Math.max(0, input.sponsorships);
  const score = findThresholdScore(count, rule.thresholds);
  const threshold = findMatchingThreshold(count, rule.thresholds);

  return {
    rawValue: count,
    count,
    score,
    maxScore: rule.maxScore,
    color: threshold.color,
    threshold,
  };
}
