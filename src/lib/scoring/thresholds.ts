import { ColorStatus } from "@prisma/client";
import { Threshold, TotalScoreThreshold, COLOR_STATUS_MAP } from "./types";
import { TRAFFIC_LIGHT_COLORS } from "@/lib/constants/colors";

/**
 * Find the score for a given value based on thresholds.
 * Thresholds are expected to be sorted by minValue in descending order.
 */
export function findThresholdScore(
  value: number,
  thresholds: Threshold[]
): number {
  // Sort thresholds by minValue descending to ensure correct order
  const sortedThresholds = [...thresholds].sort(
    (a, b) => b.minValue - a.minValue
  );

  for (const threshold of sortedThresholds) {
    if (value >= threshold.minValue) {
      return threshold.score;
    }
  }

  // If no threshold matched, return the lowest tier's score (usually 0)
  return sortedThresholds[sortedThresholds.length - 1]?.score ?? 0;
}

/**
 * Find the matching threshold for a given value.
 */
export function findMatchingThreshold(
  value: number,
  thresholds: Threshold[]
): Threshold {
  const sortedThresholds = [...thresholds].sort(
    (a, b) => b.minValue - a.minValue
  );

  for (const threshold of sortedThresholds) {
    if (value >= threshold.minValue) {
      return threshold;
    }
  }

  // Return the lowest tier threshold
  return sortedThresholds[sortedThresholds.length - 1];
}

/**
 * Find the color for a given value based on thresholds.
 */
export function findThresholdColor(
  value: number,
  thresholds: Threshold[]
): string {
  const threshold = findMatchingThreshold(value, thresholds);
  return threshold.color;
}

/**
 * Determine the overall color status based on total score.
 */
export function determineColorStatus(
  totalScore: number | null,
  thresholds: TotalScoreThreshold[]
): ColorStatus {
  if (totalScore === null) {
    return "GREY";
  }

  const sortedThresholds = [...thresholds].sort(
    (a, b) => b.minValue - a.minValue
  );

  for (const threshold of sortedThresholds) {
    if (totalScore >= threshold.minValue) {
      return COLOR_STATUS_MAP[threshold.label] || "GREY";
    }
  }

  return "RED";
}

/**
 * Get the color for a total score.
 */
export function getTotalScoreColor(
  totalScore: number | null,
  thresholds: TotalScoreThreshold[]
): string {
  if (totalScore === null) {
    return TRAFFIC_LIGHT_COLORS.GREY;
  }

  const sortedThresholds = [...thresholds].sort(
    (a, b) => b.minValue - a.minValue
  );

  for (const threshold of sortedThresholds) {
    if (totalScore >= threshold.minValue) {
      return threshold.color;
    }
  }

  return TRAFFIC_LIGHT_COLORS.RED;
}

/**
 * Validate that thresholds are properly ordered and don't overlap.
 */
export function validateThresholds(thresholds: Threshold[]): {
  valid: boolean;
  error?: string;
} {
  if (thresholds.length === 0) {
    return { valid: false, error: "At least one threshold is required" };
  }

  const sortedThresholds = [...thresholds].sort(
    (a, b) => b.minValue - a.minValue
  );

  for (let i = 0; i < sortedThresholds.length - 1; i++) {
    const current = sortedThresholds[i];
    const next = sortedThresholds[i + 1];

    // Check for gaps or overlaps
    if (current.maxValue !== null) {
      if (current.maxValue < current.minValue) {
        return {
          valid: false,
          error: `Threshold maxValue (${current.maxValue}) is less than minValue (${current.minValue})`,
        };
      }
    }

    // Ensure thresholds don't have negative scores
    if (current.score < 0) {
      return {
        valid: false,
        error: `Threshold score cannot be negative`,
      };
    }
  }

  return { valid: true };
}
