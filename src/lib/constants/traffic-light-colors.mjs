/**
 * BNI Traffic Lights - 4-Color System (shared source of truth)
 *
 * Single authoritative hex map consumed by both TypeScript (`colors.ts`
 * re-exports these) and plain-ESM (`photo-ring-color.mjs` and other
 * `.mjs` helpers that cannot import from `.ts` in production).
 *
 * Do not duplicate these hex values anywhere — always import from here
 * (directly for `.mjs`, or transitively via `colors.ts` for TypeScript).
 */

export const TRAFFIC_LIGHT_COLORS = Object.freeze({
  GREEN: "#4caf50", // Excellent / Target Met
  AMBER: "#ff9800", // Acceptable / Needs Attention
  RED: "#f44336", // Critical / Below Standard
  GREY: "#9e9e9e", // No Data / Insufficient Data
});

/**
 * Color status labels (lowercase) mapped to hex codes.
 * Used for PDF export and frontend display.
 */
export const COLOR_STATUS_HEX = Object.freeze({
  green: TRAFFIC_LIGHT_COLORS.GREEN,
  amber: TRAFFIC_LIGHT_COLORS.AMBER,
  red: TRAFFIC_LIGHT_COLORS.RED,
  grey: TRAFFIC_LIGHT_COLORS.GREY,
});
