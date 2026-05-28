import { Threshold } from "@/lib/validations/scoring-rules";
import { TRAFFIC_LIGHT_COLORS } from "@/lib/constants/colors";

/**
 * Get the color band name from a color hex code
 */
export function getColorBandName(color: string): string {
  const colorMap: Record<string, string> = {
    [TRAFFIC_LIGHT_COLORS.GREEN]: "Green",
    [TRAFFIC_LIGHT_COLORS.AMBER]: "Amber",
    [TRAFFIC_LIGHT_COLORS.RED]: "Red",
    [TRAFFIC_LIGHT_COLORS.GREY]: "Grey",
  };
  return colorMap[color.toLowerCase()] || "Unknown";
}

/**
 * Find the current threshold that a value belongs to
 */
export function findCurrentThreshold(
  value: number,
  thresholds: Threshold[]
): Threshold | null {
  const sortedThresholds = [...thresholds].sort(
    (a, b) => b.minValue - a.minValue
  );

  for (const threshold of sortedThresholds) {
    if (value >= threshold.minValue) {
      return threshold;
    }
  }

  return sortedThresholds[sortedThresholds.length - 1] || null;
}

/**
 * Find the next threshold (higher tier) that the user can reach
 * Returns only the immediate next threshold, not a higher one
 */
export function findNextThreshold(
  currentValue: number,
  thresholds: Threshold[]
): Threshold | null {
  const currentThreshold = findCurrentThreshold(currentValue, thresholds);

  if (!currentThreshold) {
    // If no current threshold, return the lowest one
    const sortedAsc = [...thresholds].sort((a, b) => a.minValue - b.minValue);
    return sortedAsc[0] || null;
  }

  // Sort thresholds by score ascending to find immediate next level
  const sortedByScore = [...thresholds].sort((a, b) => a.score - b.score);

  // Find the immediate next threshold with score higher than current
  for (const threshold of sortedByScore) {
    if (threshold.score > currentThreshold.score) {
      return threshold;
    }
  }

  return null;
}

/**
 * Get threshold information for displaying in tooltips
 */
export function getThresholdInfo(
  rawValue: number,
  score: number,
  maxScore: number,
  thresholds: Threshold[],
  formatValue: (value: number) => string,
  meetingsInPeriod: number,
  metricLabel?: string,
): {
  currentBand: string;
  nextThreshold: string | null;
  isMaxTier: boolean;
} {
  const currentThreshold = findCurrentThreshold(rawValue, thresholds);
  const nextThreshold = findNextThreshold(rawValue, thresholds);

  const currentBand = currentThreshold
    ? getColorBandName(currentThreshold.color)
    : "Unknown";

  const isMaxTier = score === maxScore || !nextThreshold;

  let nextThresholdText: string | null = null;
  if (nextThreshold && !isMaxTier) {
    const nextBandName = getColorBandName(nextThreshold.color);
    const amountNeeded = nextThreshold.minValue - rawValue;

    // Generate actionable message based on metric type
    if (metricLabel) {
      nextThresholdText = getActionableMessage(
        metricLabel,
        amountNeeded,
        nextBandName,
        rawValue,
        nextThreshold.minValue,
        currentBand,
        meetingsInPeriod,
        undefined,
      );
    } else {
      // Fallback to old format if no metric label
      const pointsGain = nextThreshold.score - score;
      const valueNeeded = formatValue(nextThreshold.minValue);
      nextThresholdText = `Reach ${valueNeeded} for ${nextThreshold.score} points (+${pointsGain})`;
    }
  }

  return {
    currentBand,
    nextThreshold: nextThresholdText,
    isMaxTier,
  };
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
 * Generate actionable tooltip message based on metric type
 */
function getActionableMessage(
  metricLabel: string,
  amountNeeded: number,
  nextBandName: string,
  currentValue: number,
  targetValue: number,
  currentBandName: string | null,
  meetingsInPeriod: number,
  additionalData?: {
    tyfcbValue?: number;
    membershipFee?: number;
    currency?: string;
  }
): string {

  // Determine tier text: "next tier" if same color, otherwise use color name with "Band"
  const tierText = currentBandName === nextBandName ? "next tier" : `${nextBandName} Band`;

  switch (metricLabel) {
    case "Attendance":
      // Attendance is a percentage - show target percentage
      return `Attend ${targetValue.toFixed(0)}% to reach ${tierText}`;

    case "1-2-1s": {
      // Show total count over 26 weeks instead of per-week
      const totalTarget = Math.ceil(targetValue * meetingsInPeriod);
      const currentTotal = Math.round(currentValue * meetingsInPeriod);
      const needed = Math.max(1, totalTarget - currentTotal);
      const moreText = currentTotal > 0 ? ' more' : '';
      return `Do ${needed}${moreText} 1-2-1${needed !== 1 ? 's' : ''} to reach ${tierText}`;
    }

    case "CEUs": {
      // Show total count over 26 weeks instead of per-week
      const totalTarget = Math.ceil(targetValue * meetingsInPeriod);
      const currentTotal = Math.round(currentValue * meetingsInPeriod);
      const needed = Math.max(1, totalTarget - currentTotal);
      const moreText = currentTotal > 0 ? ' more' : '';
      return `Complete ${needed}${moreText} CEU${needed !== 1 ? 's' : ''} to reach ${tierText}`;
    }

    case "Referrals": {
      // Show total count over 26 weeks instead of per-week
      const totalTarget = Math.ceil(targetValue * meetingsInPeriod);
      const currentTotal = Math.round(currentValue * meetingsInPeriod);
      const needed = Math.max(1, totalTarget - currentTotal);
      const moreText = currentTotal > 0 ? ' more' : '';
      return `Give ${needed}${moreText} referral${needed !== 1 ? 's' : ''} to reach ${tierText}`;
    }

    case "TYFCB": {
      // If we have the data, show missing amount
      if (additionalData?.membershipFee && additionalData?.tyfcbValue !== undefined && additionalData.membershipFee > 0) {
        const targetAmount = targetValue * Number(additionalData.membershipFee);
        const currentAmount = Number(additionalData.tyfcbValue);
        const needed = Math.max(0, targetAmount - currentAmount);
        const currencySymbol = getCurrencySymbol(additionalData.currency || 'USD');
        return `Need ${currencySymbol}${Math.round(needed).toLocaleString()} more TYFCB to reach ${tierText}`;
      }
      // Fallback to ratio if data not available
      return `Reach ${targetValue >= 30 ? Math.round(targetValue) : targetValue}x ratio to reach ${tierText}`;
    }

    case "Visitors": {
      const visitorTarget = Math.round(targetValue);
      const currentCount = Math.round(currentValue);
      const needed = Math.max(1, visitorTarget - currentCount);
      const moreText = currentCount > 0 ? ' more' : '';
      return `Bring ${needed}${moreText} visitor${needed !== 1 ? 's' : ''} to reach ${tierText}`;
    }

    case "Sponsors": {
      const sponsorTarget = Math.round(targetValue);
      const currentCount = Math.round(currentValue);
      const needed = Math.max(1, sponsorTarget - currentCount);
      const moreText = currentCount > 0 ? ' more' : '';
      return `Sponsor ${needed}${moreText} member${needed !== 1 ? 's' : ''} to reach ${tierText}`;
    }

    default:
      return `Need ${amountNeeded.toFixed(2)} more to reach ${tierText}`;
  }
}

/**
 * Interface for threshold step information
 */
export interface ThresholdStepInfo {
  message: string;
  pointsGain: number;
  targetValue: number;
  tierName: string;
}

/**
 * Get all remaining thresholds (tiers) that can be achieved
 * Returns array of actionable messages with points for each tier
 */
export function getAllRemainingThresholds(
  metricLabel: string,
  currentValue: number,
  currentScore: number,
  thresholds: Threshold[],
  meetingsInPeriod: number,
  limit: number = 10, // Show all by default
  additionalData?: {
    tyfcbValue?: number;
    membershipFee?: number;
    currency?: string;
  },
): ThresholdStepInfo[] {
  const steps: ThresholdStepInfo[] = [];

  // Sort thresholds by score ascending to get progression order
  const sortedThresholds = [...thresholds].sort((a, b) => a.score - b.score);

  // Find current tier to determine current color
  const currentThreshold = sortedThresholds.find(t => t.score === currentScore);
  const currentColorName = currentThreshold ? getColorBandName(currentThreshold.color) : null;

  // Find all thresholds above current value
  for (const threshold of sortedThresholds) {
    if (threshold.minValue > currentValue && steps.length < limit) {
      const pointsGain = threshold.score - currentScore;
      if (pointsGain > 0) {
        const tierName = getColorBandName(threshold.color);
        const message = getActionableMessage(
          metricLabel,
          threshold.minValue - currentValue,
          tierName,
          currentValue,
          threshold.minValue,
          currentColorName,
          meetingsInPeriod,
          additionalData,
        );
        steps.push({
          message,
          pointsGain,
          targetValue: threshold.minValue,
          tierName,
        });
      }
    }
  }

  return steps;
}

/**
 * Get total score band information
 */
export function getTotalScoreBandInfo(totalScore: number): {
  bandName: string;
  bandRange: string;
  pointsToNext: string | null;
} {
  let bandName = "Grey";
  let bandRange = "0-29";
  let pointsToNext: string | null = null;

  if (totalScore >= 70) {
    bandName = "Green";
    bandRange = "70-100";
    pointsToNext = null; // Already at top tier
  } else if (totalScore >= 50) {
    bandName = "Amber";
    bandRange = "50-69";
    const needed = 70 - totalScore;
    pointsToNext = `+${needed} to reach Green (70)`;
  } else if (totalScore >= 30) {
    bandName = "Red";
    bandRange = "30-49";
    const needed = 50 - totalScore;
    pointsToNext = `+${needed} to reach Amber (50)`;
  } else {
    bandName = "Grey";
    bandRange = "0-29";
    const needed = 30 - totalScore;
    pointsToNext = `+${needed} to reach Red (30)`;
  }

  return { bandName, bandRange, pointsToNext };
}
