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
 *   2. range exists but start === 0 → em-dash placeholder       (empty data)
 *   3. range absent + slide enabled → em-dash placeholder       (not yet computed)
 *   4. range absent + slide off     → em-dash placeholder       (disabled — was the bug)
 */
export interface SlideRangeDisplay {
  label: string;
  isPlaceholder: boolean;
  tooltip: string;
}

export function resolveSlideRangeDisplay(
  range: SlideRange | undefined,
  isEnabled: boolean,
): SlideRangeDisplay {
  if (range && range.start > 0) {
    const label =
      range.start === range.end
        ? `Slide ${range.start}`
        : `Slides ${range.start}${EN_DASH}${range.end}`;
    return {
      label,
      isPlaceholder: false,
      tooltip: `Position in generated PPT: ${label}`,
    };
  }
  if (!isEnabled) {
    return {
      label: EM_DASH,
      isPlaceholder: true,
      tooltip: "Disabled — not rendered",
    };
  }
  if (range && range.start === 0) {
    return {
      label: EM_DASH,
      isPlaceholder: true,
      tooltip: "No rendered slides (empty data)",
    };
  }
  return {
    label: EM_DASH,
    isPlaceholder: true,
    tooltip: "Not in the last generated deck yet. It gets a number the next time you generate the deck.",
  };
}
