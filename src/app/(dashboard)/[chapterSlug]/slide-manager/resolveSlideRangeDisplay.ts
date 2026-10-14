import type { SlideRange } from "@/hooks/useSlideDefinitions";

const EM_DASH = "—";
const EN_DASH = "–";

/**
 * Resolve what should appear in the slide-position column for a single row.
 *
 * The slot is `min-w-[5.5rem]` and MUST always render — returning null lets
 * flex collapse the column on disabled / unnumbered rows, which shifts the
 * action cluster left and breaks the toggle's column alignment across rows.
 * (R12 / 2026-05-09: a real screenshot showed disabled "Sponsor Break" rows
 * with toggles at a different X than the enabled rows above.)
 *
 * Four cases:
 *   1. range yields a real label    → "Slide N" / "Slides N-M"  (real)
 *      K1.1: when the order changed since the last generation the label stays
 *      but is flagged stale, with the tooltip "Out of date, generate to refresh"
 *   2. range exists but start === 0 → em-dash placeholder       (empty data)
 *   3. range absent + slide enabled → em-dash placeholder       (not yet computed)
 *   4. range absent + slide off     → em-dash placeholder       (disabled — was the bug)
 */
export const STALE_NUMBERING_TOOLTIP = "Out of date, generate to refresh";

export interface SlideRangeDisplay {
  label: string;
  isPlaceholder: boolean;
  isStale: boolean;
  tooltip: string;
}

export function resolveSlideRangeDisplay(
  range: SlideRange | undefined,
  isEnabled: boolean,
  numberingStale = false,
): SlideRangeDisplay {
  if (range && range.start > 0) {
    const label =
      range.start === range.end
        ? `Slide ${range.start}`
        : `Slides ${range.start}${EN_DASH}${range.end}`;
    return {
      label,
      isPlaceholder: false,
      isStale: numberingStale,
      tooltip: numberingStale
        ? `${STALE_NUMBERING_TOOLTIP} (last generated deck: ${label})`
        : `Position in generated PPT: ${label}`,
    };
  }
  if (!isEnabled) {
    return {
      label: EM_DASH,
      isPlaceholder: true,
      isStale: false,
      tooltip: "Disabled — not rendered",
    };
  }
  if (range && range.start === 0) {
    return {
      label: EM_DASH,
      isPlaceholder: true,
      isStale: false,
      tooltip: "No rendered slides (empty data)",
    };
  }
  return {
    label: EM_DASH,
    isPlaceholder: true,
    isStale: false,
    // Saving the order does not compute positions; generating a deck does.
    tooltip: "Position not yet computed — generate a deck to update",
  };
}
