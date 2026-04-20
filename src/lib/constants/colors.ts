/**
 * BNI Traffic Lights - 4-Color System
 *
 * Based on SCORING_SYSTEM.md
 * These are the ONLY colors used in the system.
 *
 * Hex values live in `./traffic-light-colors.mjs` so that plain-ESM
 * consumers (e.g. `src/lib/ppt/rules/photo-ring-color.mjs`) can share
 * the exact same source of truth without a TS/MJS drift risk.
 */

import {
  TRAFFIC_LIGHT_COLORS as _TRAFFIC_LIGHT_COLORS,
  COLOR_STATUS_HEX as _COLOR_STATUS_HEX,
} from "./traffic-light-colors.mjs";

export const TRAFFIC_LIGHT_COLORS = _TRAFFIC_LIGHT_COLORS as {
  readonly GREEN: "#4caf50";
  readonly AMBER: "#ff9800";
  readonly RED: "#f44336";
  readonly GREY: "#9e9e9e";
};

/**
 * Color status labels (lowercase) mapped to hex codes
 * Used for PDF export and frontend display
 */
export const COLOR_STATUS_HEX: Record<string, string> = _COLOR_STATUS_HEX;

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
