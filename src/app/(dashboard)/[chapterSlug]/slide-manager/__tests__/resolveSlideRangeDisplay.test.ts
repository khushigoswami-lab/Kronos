import { describe, expect, it } from "vitest";
import { resolveSlideRangeDisplay, STALE_NUMBERING_TOOLTIP } from "../resolveSlideRangeDisplay";

describe("resolveSlideRangeDisplay", () => {
  it("shows the real position, not stale, by default", () => {
    expect(resolveSlideRangeDisplay({ start: 4, end: 4 }, true)).toEqual({
      label: "Slide 4",
      isPlaceholder: false,
      isStale: false,
      tooltip: "Position in generated PPT: Slide 4",
    });
  });

  it("formats ranges for multi-page slides", () => {
    expect(resolveSlideRangeDisplay({ start: 4, end: 7 }, true).label).toBe("Slides 4–7");
  });

  it("K1.1: flags the position stale with 'Out of date, generate to refresh'", () => {
    const display = resolveSlideRangeDisplay({ start: 4, end: 4 }, true, true);
    expect(display.isStale).toBe(true);
    expect(display.label).toBe("Slide 4");
    expect(display.tooltip).toContain(STALE_NUMBERING_TOOLTIP);
    expect(STALE_NUMBERING_TOOLTIP).toBe("Out of date, generate to refresh");
  });

  it("never marks placeholders stale", () => {
    expect(resolveSlideRangeDisplay(undefined, false, true).isStale).toBe(false);
    expect(resolveSlideRangeDisplay({ start: 0, end: 0 }, true, true).isStale).toBe(false);
    expect(resolveSlideRangeDisplay(undefined, true, true).isStale).toBe(false);
  });

  it("K1.1: 'not yet computed' tooltip says to generate, not to save the order", () => {
    const display = resolveSlideRangeDisplay(undefined, true);
    expect(display.tooltip).toMatch(/generate a deck/i);
    expect(display.tooltip).not.toMatch(/save the slide order/i);
  });
});
