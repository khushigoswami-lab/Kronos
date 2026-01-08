import { ScoringRule, MetricScore } from "../types";
import { findThresholdScore, findMatchingThreshold } from "../thresholds";

export interface VisitorInput {
  visitorsInvited: number; // Total visitors over rolling 6 months
}

export interface VisitorScore extends MetricScore {
  count: number;
}

/**
 * Calculate visitors invited score.
 *
 * This is a cumulative 6-month count.
 *
 * Thresholds (default):
 * - >= 5 = 25 points (Green)
 * - = 4 = 20 points (Light Green)
 * - = 3 = 15 points (Yellow)
 * - = 2 = 10 points (Orange)
 * - = 1 = 5 points (Light Orange)
 * - = 0 = 0 points (Red)
 */
export function calculateVisitorScore(
  input: VisitorInput,
  rule: ScoringRule
): VisitorScore {
  const count = Math.max(0, input.visitorsInvited);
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
