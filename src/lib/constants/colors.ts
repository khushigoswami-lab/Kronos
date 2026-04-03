/**
 * BNI Traffic Lights - 4-Color System
 *
 * Based on SCORING_SYSTEM.md
 * These are the ONLY colors used in the system.
 */

export const TRAFFIC_LIGHT_COLORS = {
  GREEN: "#4caf50",  // Excellent / Target Met
  AMBER: "#ff9800",  // Acceptable / Needs Attention
  RED: "#f44336",    // Critical / Below Standard
  GREY: "#9e9e9e",   // No Data / Insufficient Data
} as const;

/**
 * Color status labels (lowercase) mapped to hex codes
 * Used for PDF export and frontend display
 */
export const COLOR_STATUS_HEX: Record<string, string> = {
  green: TRAFFIC_LIGHT_COLORS.GREEN,
  amber: TRAFFIC_LIGHT_COLORS.AMBER,
  red: TRAFFIC_LIGHT_COLORS.RED,
  grey: TRAFFIC_LIGHT_COLORS.GREY,
};

/**
 * Total score thresholds
 * Based on SCORING_SYSTEM.md
 */
export const TOTAL_SCORE_COLORS = {
  GREEN: { min: 70, color: TRAFFIC_LIGHT_COLORS.GREEN, label: "green" },
  AMBER: { min: 50, color: TRAFFIC_LIGHT_COLORS.AMBER, label: "amber" },
  RED: { min: 30, color: TRAFFIC_LIGHT_COLORS.RED, label: "red" },
  GREY: { min: 0, color: TRAFFIC_LIGHT_COLORS.GREY, label: "grey" },
} as const;

/**
 * Read a CSS variable value at runtime (for chart libraries that need hex values).
 * Falls back to the provided default if the var isn't available (SSR).
 */
export function getCssVar(name: string, fallback: string): string {
  if (typeof window === "undefined") return fallback;
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback;
}

/**
 * Get chart colors from CSS variables (theme-aware).
 * Call inside components after mount.
 */
export function getChartColors() {
  return {
    line: getCssVar("--chart-line", "#237DBD"),
    grid: getCssVar("--chart-grid", "#EEEEEE"),
    text: getCssVar("--chart-text", "#656565"),
  };
}
