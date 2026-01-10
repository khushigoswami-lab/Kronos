import { Threshold, TotalScoreThreshold } from "@/lib/validations/scoring-rules";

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
 */
export function findNextThreshold(
  currentValue: number,
  thresholds: Threshold[]
): Threshold | null {
  const sortedThresholds = [...thresholds].sort(
    (a, b) => b.minValue - a.minValue
  );

  // Find the first threshold with minValue > currentValue
  for (const threshold of sortedThresholds) {
    if (threshold.minValue > currentValue) {
      // This is a potential next threshold
      // Make sure there isn't a higher one that the user already meets
      const currentThreshold = findCurrentThreshold(currentValue, thresholds);
      if (!currentThreshold || threshold.score > currentThreshold.score) {
        return threshold;
      }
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
  formatValue: (value: number) => string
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
    const pointsGain = nextThreshold.score - score;
    const valueNeeded = formatValue(nextThreshold.minValue);
    nextThresholdText = `Reach ${valueNeeded} for ${nextThreshold.score} points (+${pointsGain})`;
  }

  return {
    currentBand,
    nextThreshold: nextThresholdText,
    isMaxTier,
  };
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
