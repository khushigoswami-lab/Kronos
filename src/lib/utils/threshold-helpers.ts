import { Threshold } from "@/lib/validations/scoring-rules";

/**
 * Get the color band name from a color hex code
 */
export function getColorBandName(color: string): string {
  const colorMap: Record<string, string> = {
    "#4caf50": "Green",
    "#ff9800": "Amber",
    "#f44336": "Red",
    "#9e9e9e": "Grey",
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
  metricLabel?: string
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
        nextThreshold.minValue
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
 * Generate actionable tooltip message based on metric type
 */
function getActionableMessage(
  metricLabel: string,
  amountNeeded: number,
  nextBandName: string,
  currentValue: number,
  targetValue: number
): string {
  // Round up for counts (can't have partial meetings/referrals)
  const countNeeded = Math.ceil(amountNeeded);

  switch (metricLabel) {
    case "Attendance":
      // Attendance is a percentage
      if (amountNeeded > 0) {
        const meetingsNeeded = Math.ceil(amountNeeded / 10); // Rough estimate
        return `Attend ${meetingsNeeded} more ${meetingsNeeded === 1 ? 'meeting' : 'meetings'} to reach ${nextBandName} Band`;
      }
      return `Reach ${targetValue.toFixed(0)}% to reach ${nextBandName} Band`;

    case "1-2-1s":
      return `Need ${countNeeded.toFixed(2)} more per week to reach ${nextBandName} Band`;

    case "CEUs":
      return `Need ${countNeeded.toFixed(2)} more per week to reach ${nextBandName} Band`;

    case "Referrals":
      return `Need ${countNeeded.toFixed(2)} more per week to reach ${nextBandName} Band`;

    case "TYFCB":
      // TYFCB is a ratio/multiplier
      if (amountNeeded < 1) {
        return `Improve ratio by ${amountNeeded.toFixed(1)}x to reach ${nextBandName} Band`;
      }
      return `Reach ${targetValue.toFixed(0)}x to reach ${nextBandName} Band`;

    case "Visitors":
      return `Bring ${countNeeded} more ${countNeeded === 1 ? 'visitor' : 'visitors'} to reach ${nextBandName} Band`;

    case "Sponsors":
      return `Sponsor ${countNeeded} more ${countNeeded === 1 ? 'member' : 'members'} to reach ${nextBandName} Band`;

    default:
      return `Need ${amountNeeded.toFixed(2)} more to reach ${nextBandName} Band`;
  }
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
