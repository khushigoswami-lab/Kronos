import { describe, it, expect } from "vitest";
import { collectOverflowRows, MAX_VISIBLE_PAGES } from "../collect-overflow-rows";
import type { SlideRange } from "@/hooks/useSlideDefinitions";

function r(start: number, end: number): SlideRange {
  return { start, end };
}

describe("collectOverflowRows (R12 — sub-row clutter cap)", () => {
  it("returns empty list when there is no base range for the slide", () => {
    const numbering: Record<string, SlideRange> = {};
    expect(collectOverflowRows("slide_xyz", numbering)).toEqual([]);
  });

  it("returns empty list when base range start <= 0 (disabled / empty data)", () => {
    const numbering: Record<string, SlideRange> = {
      slide_xyz: r(0, 0),
      slide_xyz__2: r(45, 45),
    };
    expect(collectOverflowRows("slide_xyz", numbering)).toEqual([]);
  });

  it("returns empty list for a single-page slide (totalPages === 1)", () => {
    const numbering: Record<string, SlideRange> = {
      slide_one: r(7, 7),
    };
    expect(collectOverflowRows("slide_one", numbering)).toEqual([]);
  });

  it("returns sub-rows for FFF (2 pages, well under MAX_VISIBLE_PAGES)", () => {
    const numbering: Record<string, SlideRange> = {
      slide_fff: r(267, 268),
      slide_fff__2: r(268, 268),
    };
    const out = collectOverflowRows("slide_fff", numbering);
    expect(out).toHaveLength(1);
    expect(out[0]).toEqual({ key: "slide_fff__2", range: r(268, 268) });
  });

  it("returns sub-rows for Power Slot Media (5 pages, ≤ MAX_VISIBLE_PAGES)", () => {
    const numbering: Record<string, SlideRange> = {
      slide_power_slot: r(100, 104),
      slide_power_slot__2: r(101, 101),
      slide_power_slot__3: r(102, 102),
      slide_power_slot__4: r(103, 103),
      slide_power_slot__5: r(104, 104),
    };
    const out = collectOverflowRows("slide_power_slot", numbering);
    expect(out).toHaveLength(4);
    expect(out.map((o) => o.key)).toEqual([
      "slide_power_slot__2",
      "slide_power_slot__3",
      "slide_power_slot__4",
      "slide_power_slot__5",
    ]);
  });

  it("returns NO sub-rows for Weekly Presentation (69 pages, > MAX_VISIBLE_PAGES)", () => {
    const numbering: Record<string, SlideRange> = {
      slide_weekly_pres: r(50, 118),
    };
    for (let p = 2; p <= 69; p++) {
      numbering[`slide_weekly_pres__${p}`] = r(50 + p - 1, 50 + p - 1);
    }
    expect(collectOverflowRows("slide_weekly_pres", numbering)).toEqual([]);
  });

  it("MAX_VISIBLE_PAGES is exposed and equals 6 (matches plan threshold)", () => {
    expect(MAX_VISIBLE_PAGES).toBe(6);
  });

  it("returns sub-rows when totalPages exactly equals MAX_VISIBLE_PAGES (boundary)", () => {
    const numbering: Record<string, SlideRange> = {
      slide_six: r(10, 15),
      slide_six__2: r(11, 11),
      slide_six__3: r(12, 12),
      slide_six__4: r(13, 13),
      slide_six__5: r(14, 14),
      slide_six__6: r(15, 15),
    };
    expect(collectOverflowRows("slide_six", numbering)).toHaveLength(5);
  });

  it("excludes sub-rows just over the threshold (totalPages === MAX_VISIBLE_PAGES + 1)", () => {
    const numbering: Record<string, SlideRange> = {
      slide_seven: r(20, 26),
      slide_seven__2: r(21, 21),
      slide_seven__3: r(22, 22),
    };
    expect(collectOverflowRows("slide_seven", numbering)).toEqual([]);
  });

  it("stops walking pages at the first missing or zero-start entry", () => {
    const numbering: Record<string, SlideRange> = {
      slide_gappy: r(30, 32),
      slide_gappy__2: r(31, 31),
      // __3 missing — stop here
      slide_gappy__4: r(33, 33),
    };
    const out = collectOverflowRows("slide_gappy", numbering);
    expect(out).toHaveLength(1);
    expect(out[0].key).toBe("slide_gappy__2");
  });
});
