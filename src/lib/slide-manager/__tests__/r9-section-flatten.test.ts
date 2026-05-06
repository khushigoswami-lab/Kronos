/**
 * R9 / M29 — flattenIntoSectionBlocks pure helper tests.
 *
 * Locks in the contract for the canonical-section-block flattener used by
 * handleDragEnd, handleMoveSlide, and the groupedSlides memo:
 *   1. Slides emit grouped by section, in canonical SLIDE_SECTIONS order.
 *   2. Within each section, original displayOrder order is preserved.
 *   3. Orphan sections (not in canonical) emit alphabetically AFTER all
 *      canonical sections.
 *   4. Empty input -> empty output.
 *   5. Already-flat input -> identity (idempotent / stable).
 */
import { describe, it, expect } from "vitest";
import { flattenIntoSectionBlocks } from "../section-flatten";

interface TestSlide {
  id: string;
  section: string;
  displayOrder: number;
}

describe("flattenIntoSectionBlocks — canonical ordering", () => {
  it("groups 5 slides across 2 canonical sections in canonical order", () => {
    // "Opening" appears BEFORE "Mentors" in canonical SLIDE_SECTIONS.
    // Even when interleaved by displayOrder, the output must show all
    // Opening slides first, then all Mentors slides.
    const slides: TestSlide[] = [
      { id: "m1", section: "Mentors", displayOrder: 1 },
      { id: "o1", section: "Opening", displayOrder: 2 },
      { id: "m2", section: "Mentors", displayOrder: 3 },
      { id: "o2", section: "Opening", displayOrder: 4 },
      { id: "m3", section: "Mentors", displayOrder: 5 },
    ];
    const out = flattenIntoSectionBlocks(slides);
    expect(out.map((s) => s.id)).toEqual(["o1", "o2", "m1", "m2", "m3"]);
  });

  it("preserves within-section displayOrder ordering", () => {
    const slides: TestSlide[] = [
      { id: "o3", section: "Opening", displayOrder: 30 },
      { id: "o1", section: "Opening", displayOrder: 10 },
      { id: "o2", section: "Opening", displayOrder: 20 },
    ];
    const out = flattenIntoSectionBlocks(slides);
    expect(out.map((s) => s.id)).toEqual(["o1", "o2", "o3"]);
  });
});

describe("flattenIntoSectionBlocks — edge cases", () => {
  it("returns empty array for empty input", () => {
    expect(flattenIntoSectionBlocks([])).toEqual([]);
  });

  it("emits orphan sections alphabetically after all canonical sections", () => {
    // "Zorped" and "Aardvark" are orphan sections (not in SLIDE_SECTIONS).
    // They must appear after canonical sections, sorted alphabetically.
    const slides: TestSlide[] = [
      { id: "z1", section: "Zorped", displayOrder: 1 },
      { id: "a1", section: "Aardvark", displayOrder: 2 },
      { id: "o1", section: "Opening", displayOrder: 3 },
    ];
    const out = flattenIntoSectionBlocks(slides);
    expect(out.map((s) => s.id)).toEqual(["o1", "a1", "z1"]);
  });

  it("emits ONLY orphan sections alphabetically when no canonical present", () => {
    const slides: TestSlide[] = [
      { id: "c1", section: "Charlie", displayOrder: 1 },
      { id: "a1", section: "Alpha", displayOrder: 2 },
      { id: "b1", section: "Bravo", displayOrder: 3 },
    ];
    const out = flattenIntoSectionBlocks(slides);
    expect(out.map((s) => s.id)).toEqual(["a1", "b1", "c1"]);
  });

  it("is stable: re-running on already-section-clean input is a no-op (same id order)", () => {
    const slides: TestSlide[] = [
      { id: "o1", section: "Opening", displayOrder: 1 },
      { id: "o2", section: "Opening", displayOrder: 2 },
      { id: "m1", section: "Mentors", displayOrder: 3 },
      { id: "m2", section: "Mentors", displayOrder: 4 },
    ];
    const once = flattenIntoSectionBlocks(slides);
    const twice = flattenIntoSectionBlocks(once);
    expect(twice.map((s) => s.id)).toEqual(once.map((s) => s.id));
    expect(once.map((s) => s.id)).toEqual(["o1", "o2", "m1", "m2"]);
  });
});
