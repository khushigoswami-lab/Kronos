/**
 * R9 / M29 — groupedSlides iterates canonical SLIDE_SECTIONS order, hides
 * empty canonical sections, places orphan sections LAST (alphabetical),
 * and marks orphans with isOrphan: true so the page can render the
 * subtle "(orphan)" suffix.
 */
import { describe, it, expect } from "vitest";
import { groupSlidesBySection } from "../group-slides-by-section";

interface TestSlide {
  id: string;
  section: string;
}

function mk(id: string, section: string): TestSlide {
  return { id, section };
}

describe("R9 groupSlidesBySection — canonical render order", () => {
  it("returns sections in canonical SLIDE_SECTIONS order", () => {
    // Pass slides in deliberately wrong (anti-canonical) order; expect
    // the output to walk SLIDE_SECTIONS and emit each non-empty section
    // in canonical order.
    const slides = [
      mk("c1", "Closing"),
      mk("o1", "Opening"),
      mk("m1", "Mentors"),
    ];
    const groups = groupSlidesBySection(slides);
    expect(groups.map((g) => g.section)).toEqual([
      "Opening",
      "Mentors",
      "Closing",
    ]);
    expect(groups.every((g) => !g.isOrphan)).toBe(true);
  });

  it("hides empty canonical sections (no header is emitted for them)", () => {
    // Only Opening and Closing are populated. Mentors and the other 19
    // canonical sections must NOT appear as empty headers.
    const slides = [mk("o1", "Opening"), mk("c1", "Closing")];
    const groups = groupSlidesBySection(slides);
    expect(groups.map((g) => g.section)).toEqual(["Opening", "Closing"]);
  });

  it("places orphan sections LAST, alphabetically, with isOrphan = true", () => {
    const slides = [
      mk("o1", "Opening"),
      mk("z1", "Zorped"), // orphan
      mk("a1", "Aardvark"), // orphan
      mk("m1", "Mentors"),
    ];
    const groups = groupSlidesBySection(slides);
    expect(groups.map((g) => g.section)).toEqual([
      "Opening",
      "Mentors",
      "Aardvark",
      "Zorped",
    ]);
    // First two are canonical (not orphan), last two are orphan.
    expect(groups.map((g) => g.isOrphan)).toEqual([false, false, true, true]);
  });

  it("returns an empty array for empty input", () => {
    expect(groupSlidesBySection([])).toEqual([]);
  });

  it("preserves the in-section order the caller passed in (no within-section sort)", () => {
    // Within a section the helper does NOT re-sort — that's the caller's
    // job (filteredSlides has already been sorted by displayOrder). We
    // assert the helper emits slides in the order it received them within
    // the same section.
    const slides = [
      mk("o3", "Opening"),
      mk("o1", "Opening"),
      mk("o2", "Opening"),
    ];
    const groups = groupSlidesBySection(slides);
    expect(groups[0].slides.map((s) => s.id)).toEqual(["o3", "o1", "o2"]);
  });
});
