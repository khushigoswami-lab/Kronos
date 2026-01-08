import { ScoringRule, MetricScore } from "../types";
import { findThresholdScore, findMatchingThreshold } from "../thresholds";

export interface TYFCBInput {
  tyfcbValue: number; // Total TYFCB value over rolling 6 months
  membershipFee: number; // Annual membership fee for the chapter
}

export interface TYFCBScore extends MetricScore {
  ratio: number;
}

/**
 * Calculate TYFCB (Thank You For Closed Business) score.
 *
 * The ratio is: TYFCB Value / Membership Fee
 *
 * Thresholds (default):
 * - >= 30 = 5 points (Green)
 * - >= 15 = 4 points (Light Green)
 * - >= 5 = 3 points (Yellow)
 * - >= 2 = 2 points (Orange)
 * - > 0 = 1 point (Light Orange)
 * - = 0 = 0 points (Red)
 */
export function calculateTYFCBScore(
  input: TYFCBInput,
  rule: ScoringRule
): TYFCBScore {
  // Calculate ratio - avoid division by zero
  let ratio = 0;
  if (input.membershipFee > 0) {
    ratio = input.tyfcbValue / input.membershipFee;
  } else if (input.tyfcbValue > 0) {
    // If no membership fee but has TYFCB value, give max ratio
    ratio = 100;
  }

  const score = findThresholdScore(ratio, rule.thresholds);
  const threshold = findMatchingThreshold(ratio, rule.thresholds);

  return {
    rawValue: input.tyfcbValue,
    ratio: Math.round(ratio * 100) / 100, // Round to 2 decimal places
    score,
    maxScore: rule.maxScore,
    color: threshold.color,
    threshold,
  };
}
