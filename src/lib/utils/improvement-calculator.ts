import { findCurrentThreshold } from "./threshold-helpers";
import {
  DEFAULT_SCORING_RULES,
  METRIC_INFO,
  type MetricName,
  type Threshold,
} from "@/lib/validations/scoring-rules";
import { TRAFFIC_LIGHT_COLORS } from "@/lib/constants/colors";

export interface TierInfo {
  minValue: number;
  score: number;
  color: string;
  colorName: string; // "Red", "Amber", "Green", "Grey"
}

export interface ThresholdStep {
  targetValue: number;
  targetScore: number;
  pointsGain: number;
  actionText: string;
  color: string;
  colorName: string;
}

export interface ImprovementOpportunity {
  metricName: MetricName;
  metricLabel: string;
  currentValue: number;
  currentScore: number;
  maxScore: number;
  totalPointsAvailable: number;
  steps: ThresholdStep[];
  currentColor: string;
  priorityScore: number;
  // New fields for segmented progress bar
  allTiers: TierInfo[];
  currentTierIndex: number; // -1 if below all tiers, 0-based index otherwise
}

/**
 * R15 — Resolve the effective rolling-window meeting count for a MonthlyScore,
 * falling back to 26 (a tenured chapter's typical 6-month total) when the
 * persisted value is missing. Use this anywhere the UI multiplies a per-week
 * rate by a window length to produce an absolute target ("Give 3 more refs").
 *
 * Hard Rule #7: no cap. 27, 28+ are legitimate values (extra training events).
 * Trust the persisted value.
 */
export function getEffectiveMeetingsInPeriod(
  monthlyScore: { meetingsInPeriod?: number | null } | null | undefined,
): number {
  const raw = monthlyScore?.meetingsInPeriod;
  if (raw == null || raw <= 0) return 26;
  return raw;
}

/**
 * Get color name from hex color
 */
function getColorName(color: string): string {
  const colorLower = color?.toLowerCase() || "";
  if (colorLower.includes(TRAFFIC_LIGHT_COLORS.GREEN) || colorLower.includes("green")) {
    return "Green";
  } else if (colorLower.includes(TRAFFIC_LIGHT_COLORS.AMBER) || colorLower.includes("amber") || colorLower.includes("yellow")) {
    return "Amber";
  } else if (colorLower.includes(TRAFFIC_LIGHT_COLORS.RED) || colorLower.includes("red")) {
    return "Red";
  } else if (colorLower.includes(TRAFFIC_LIGHT_COLORS.GREY) || colorLower.includes("grey") || colorLower.includes("gray")) {
    return "Grey";
  }
  return "Grey";
}

/**
 * Get currency symbol from currency code
 */
function getCurrencySymbol(currency: string): string {
  const symbols: Record<string, string> = {
    'USD': '$',
    'INR': '₹',
    'EUR': '€',
    'GBP': '£',
    'JPY': '¥',
    'AUD': 'A$',
    'CAD': 'C$',
  };
  return symbols[currency] || currency + ' ';
}

/**
 * Find all remaining thresholds above the current level
 */
function findAllRemainingThresholds(
  currentValue: number,
  thresholds: Threshold[]
): Threshold[] {
  const currentThreshold = findCurrentThreshold(currentValue, thresholds);

  if (!currentThreshold) {
    // If no current threshold, return all thresholds sorted by score
    return [...thresholds].sort((a, b) => a.score - b.score);
  }

  // Return all thresholds with score higher than current, sorted by score ascending
  return [...thresholds]
    .filter((t) => t.score > currentThreshold.score)
    .sort((a, b) => a.score - b.score);
}

/**
 * Find current tier index (0-based) from sorted tiers
 * Returns -1 if below all tiers
 */
function findCurrentTierIndex(currentValue: number, sortedTiers: TierInfo[]): number {
  // Tiers are sorted by score ascending (lowest tier first)
  // Find the highest tier the user has achieved
  let currentIndex = -1;
  for (let i = 0; i < sortedTiers.length; i++) {
    if (currentValue >= sortedTiers[i].minValue) {
      currentIndex = i;
    }
  }
  return currentIndex;
}

/**
 * Generate action text for a threshold step based on metric type
 * Shows total count needed and tier color name
 * If current tier color matches target tier color, says "next tier" instead
 */
function generateStepActionText(
  metricName: MetricName,
  targetValue: number,
  currentValue: number,
  meetingsInPeriod: number,
  tierColorName: string,
  currentTierColorName: string | null,
  pointsGain: number,
  additionalData?: {
    tyfcbValue?: number;
    membershipFee?: number;
    currency?: string;
  }
): string {
  // If current tier color is the same as target, say "next tier" instead
  const tierText = currentTierColorName === tierColorName ? "next tier" : tierColorName;

  switch (metricName) {
    case "attendance":
      return `Attend ${targetValue.toFixed(0)}% to reach ${tierText} +${pointsGain}`;
    case "one_to_one": {
      // Calculate total needed: targetValue (per-week) * meetingsInPeriod
      const totalNeeded = Math.ceil(targetValue * meetingsInPeriod);
      const currentTotal = Math.round(currentValue * meetingsInPeriod);
      const needed = Math.max(1, totalNeeded - currentTotal);
      // Only say "more" if they already have some
      const moreText = currentTotal > 0 ? " more" : "";
      return `Do ${needed}${moreText} 1-2-1${needed !== 1 ? "s" : ""} to reach ${tierText} +${pointsGain}`;
    }
    case "ceu": {
      const totalNeeded = Math.ceil(targetValue * meetingsInPeriod);
      const currentTotal = Math.round(currentValue * meetingsInPeriod);
      const needed = Math.max(1, totalNeeded - currentTotal);
      const moreText = currentTotal > 0 ? " more" : "";
      return `Complete ${needed}${moreText} CEU${needed !== 1 ? "s" : ""} to reach ${tierText} +${pointsGain}`;
    }
    case "referral": {
      const totalNeeded = Math.ceil(targetValue * meetingsInPeriod);
      const currentTotal = Math.round(currentValue * meetingsInPeriod);
      const needed = Math.max(1, totalNeeded - currentTotal);
      const moreText = currentTotal > 0 ? " more" : "";
      return `Give ${needed}${moreText} referral${needed !== 1 ? "s" : ""} to reach ${tierText} +${pointsGain}`;
    }
    case "tyfcb": {
      // If we have the data, show missing amount
      if (additionalData?.membershipFee && additionalData?.tyfcbValue !== undefined && additionalData.membershipFee > 0) {
        const targetAmount = targetValue * additionalData.membershipFee;
        const currentAmount = additionalData.tyfcbValue;
        const needed = Math.max(0, targetAmount - currentAmount);
        const currencySymbol = getCurrencySymbol(additionalData.currency || 'USD');
        return `Need ${currencySymbol}${Math.round(needed).toLocaleString()} more TYFCB to reach ${tierText} +${pointsGain}`;
      }
      // Fallback to ratio if data not available
      return `Reach ${targetValue >= 30 ? Math.round(targetValue) : targetValue}x ratio to reach ${tierText} +${pointsGain}`;
    }
    case "visitor": {
      const visitorTarget = Math.round(targetValue);
      const currentCount = Math.round(currentValue);
      const needed = Math.max(1, visitorTarget - currentCount);
      const moreText = currentCount > 0 ? " more" : "";
      return `Bring ${needed}${moreText} visitor${needed !== 1 ? "s" : ""} to reach ${tierText} +${pointsGain}`;
    }
    case "sponsor": {
      const sponsorTarget = Math.round(targetValue);
      const currentCount = Math.round(currentValue);
      const needed = Math.max(1, sponsorTarget - currentCount);
      const moreText = currentCount > 0 ? " more" : "";
      return `Sponsor ${needed}${moreText} member${needed !== 1 ? "s" : ""} to reach ${tierText} +${pointsGain}`;
    }
    default:
      return `Reach ${targetValue.toFixed(2)} to reach ${tierText} +${pointsGain}`;
  }
}

/**
 * Calculate improvement opportunities with step-by-step progression
 * Accepts flat Prisma MonthlyScore format
 */
export function calculateImprovementOpportunities(
  monthlyScore: any, // MonthlyScore from Prisma (flat format)
  meetingsInPeriod: number, // Required; resolve via getEffectiveMeetingsInPeriod()
  additionalData?: {
    tyfcbValue?: number;
    membershipFee?: number;
    currency?: string;
  }
): ImprovementOpportunity[] {
  const opportunities: ImprovementOpportunity[] = [];

  // Handle both flat Prisma format and nested format for backwards compatibility
  const metrics: Record<
    MetricName,
    { value: number; score: number; maxScore: number; color: string }
  > = {
    attendance: {
      // Flat format: attendanceRate, nested format: attendance.rate
      value: Number(monthlyScore.attendanceRate ?? monthlyScore.attendance?.rate ?? 0),
      score: monthlyScore.attendanceScore ?? monthlyScore.attendance?.score ?? 0,
      maxScore: monthlyScore.attendance?.maxScore ?? 10,
      color: monthlyScore.attendance?.color ?? "",
    },
    one_to_one: {
      value: Number(monthlyScore.oneToOnePerWeek ?? monthlyScore.oneToOne?.perWeek ?? 0),
      score: monthlyScore.oneToOneScore ?? monthlyScore.oneToOne?.score ?? 0,
      maxScore: monthlyScore.oneToOne?.maxScore ?? 20,
      color: monthlyScore.oneToOne?.color ?? "",
    },
    ceu: {
      value: Number(monthlyScore.ceuPerWeek ?? monthlyScore.ceu?.perWeek ?? 0),
      score: monthlyScore.ceuScore ?? monthlyScore.ceu?.score ?? 0,
      maxScore: monthlyScore.ceu?.maxScore ?? 10,
      color: monthlyScore.ceu?.color ?? "",
    },
    referral: {
      value: Number(monthlyScore.referralsPerWeek ?? monthlyScore.referral?.perWeek ?? 0),
      score: monthlyScore.referralScore ?? monthlyScore.referral?.score ?? 0,
      maxScore: monthlyScore.referral?.maxScore ?? 25,
      color: monthlyScore.referral?.color ?? "",
    },
    tyfcb: {
      value: Number(monthlyScore.tyfcbRatio ?? monthlyScore.tyfcb?.ratio ?? 0),
      score: monthlyScore.tyfcbScore ?? monthlyScore.tyfcb?.score ?? 0,
      maxScore: monthlyScore.tyfcb?.maxScore ?? 5,
      color: monthlyScore.tyfcb?.color ?? "",
    },
    visitor: {
      value: monthlyScore.visitorCount ?? monthlyScore.visitor?.count ?? 0,
      score: monthlyScore.visitorScore ?? monthlyScore.visitor?.score ?? 0,
      maxScore: monthlyScore.visitor?.maxScore ?? 25,
      color: monthlyScore.visitor?.color ?? "",
    },
    sponsor: {
      value: monthlyScore.sponsorCount ?? monthlyScore.sponsor?.count ?? 0,
      score: monthlyScore.sponsorScore ?? monthlyScore.sponsor?.score ?? 0,
      maxScore: monthlyScore.sponsor?.maxScore ?? 5,
      color: monthlyScore.sponsor?.color ?? "",
    },
  };

  // Process each metric
  for (const [metricKey, metricData] of Object.entries(metrics)) {
    const metricName = metricKey as MetricName;
    const rule = DEFAULT_SCORING_RULES[metricName];

    if (!rule) continue;

    // Build all tiers info (sorted by score ascending)
    const allTiers: TierInfo[] = [...rule.thresholds]
      .sort((a, b) => a.score - b.score)
      .map((t) => ({
        minValue: t.minValue,
        score: t.score,
        color: t.color,
        colorName: getColorName(t.color),
      }));

    // Find current tier index
    const currentTierIndex = findCurrentTierIndex(metricData.value, allTiers);

    // Find all remaining thresholds
    const remainingThresholds = findAllRemainingThresholds(
      metricData.value,
      rule.thresholds
    );

    // Skip if already at max tier
    if (remainingThresholds.length === 0) continue;

    // Get current tier color name (null if below all tiers)
    const currentTierColorName = currentTierIndex >= 0
      ? allTiers[currentTierIndex].colorName
      : null;

    // Create threshold steps
    const steps: ThresholdStep[] = [];
    let previousScore = metricData.score;

    for (const threshold of remainingThresholds) {
      const pointsGain = threshold.score - previousScore;
      const tierColorName = getColorName(threshold.color);
      const actionText = generateStepActionText(
        metricName,
        threshold.minValue,
        metricData.value,
        meetingsInPeriod,
        tierColorName,
        currentTierColorName,
        pointsGain,
        additionalData
      );

      steps.push({
        targetValue: threshold.minValue,
        targetScore: threshold.score,
        pointsGain,
        actionText,
        color: threshold.color,
        colorName: tierColorName,
      });

      previousScore = threshold.score;
    }

    // Calculate total points available
    const totalPointsAvailable = steps.reduce(
      (sum, step) => sum + step.pointsGain,
      0
    );

    // Calculate efficiency (inverse of gap to first improvement)
    const firstThreshold = remainingThresholds[0];
    const gapToFirst = firstThreshold.minValue - metricData.value;
    const efficiency =
      metricData.value > 0 ? 1 / (gapToFirst / metricData.value + 1) : 0.5;

    // Strategic value multipliers
    const strategicValue =
      metricName === "referral" || metricName === "visitor"
        ? 1.5
        : metricName === "one_to_one" || metricName === "attendance"
        ? 1.0
        : 0.8;

    // Calculate priority score
    const priorityScore =
      totalPointsAvailable * 0.6 + efficiency * 0.3 + strategicValue * 0.1;

    opportunities.push({
      metricName,
      metricLabel: METRIC_INFO[metricName].label,
      currentValue: metricData.value,
      currentScore: metricData.score,
      maxScore: metricData.maxScore,
      totalPointsAvailable,
      steps,
      currentColor: metricData.color,
      priorityScore,
      allTiers,
      currentTierIndex,
    });
  }

  // Sort by priority score descending, then by total points descending
  return opportunities.sort((a, b) => {
    if (Math.abs(a.priorityScore - b.priorityScore) < 0.01) {
      return b.totalPointsAvailable - a.totalPointsAvailable;
    }
    return b.priorityScore - a.priorityScore;
  });
}
