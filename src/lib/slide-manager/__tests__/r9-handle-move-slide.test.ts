/**
 * R9 / M29 — handleMoveSlide (driven by per-row Move-to-section dropdown).
 *
 * Asserts the contract:
 *   1. The chosen slide's section is updated to the target section.
 *   2. localSlides is re-flattened into canonical section blocks.
 *   3. The moved slide lands at the END of the target section's block.
 *   4. displayOrder is re-emitted 1..N across the whole deck.
 *   5. setHasUnsavedChanges(true) is called.
 *   6. toast.success("Moved to <section>") fires.
 *   7. Calling on an unknown slideId is a safe no-op for state shape.
 */
import { describe, it, expect, vi } from "vitest";
import {
  buildHandleMoveSlide,
  type SectionBlockSlide,
} from "../section-block-handlers";

interface TestSlide extends SectionBlockSlide {
  label: string;
}

function mk(id: string, section: string, displayOrder: number): TestSlide {
  return { id, section, displayOrder, label: id };
}

function setup(initial: TestSlide[]) {
  let slides: TestSlide[] | null = initial;
  const setSlides = vi.fn((next: TestSlide[]) => {
    slides = next;
  });
  const setHasUnsavedChanges = vi.fn();
  const toastSuccess = vi.fn();
  const handler = buildHandleMoveSlide<TestSlide>({
    getSlides: () => slides,
    setSlides,
    setHasUnsavedChanges,
    toastSuccess,
  });
  return {
    handler,
    setSlides,
    setHasUnsavedChanges,
    toastSuccess,
    getSlides: () => slides,
  };
}

describe("R9 buildHandleMoveSlide", () => {
  it("places the moved slide at the END of the target section block (canonical order)", () => {
    // Initial: [o1, o2, m1, c1, c2]. Move o1 to "Closing".
    // After: [o2 (Opening)] [m1 (Mentors)] [c1, c2, o1 (Closing)].
    // Within each section the original displayOrder ordering of the
    // remaining members is preserved; the moved slide goes at the END of
    // its new section.
    const initial = [
      mk("o1", "Opening", 1),
      mk("o2", "Opening", 2),
      mk("m1", "Mentors", 3),
      mk("c1", "Closing", 4),
      mk("c2", "Closing", 5),
    ];
    const { handler, getSlides } = setup(initial);
    handler("o1", "Closing");
    const next = getSlides()!;
    expect(next.map((s) => s.id)).toEqual(["o2", "m1", "c1", "c2", "o1"]);
    expect(next.find((s) => s.id === "o1")!.section).toBe("Closing");
  });

  it("re-emits displayOrder = i + 1 across the whole deck", () => {
    const initial = [
      mk("o1", "Opening", 5),
      mk("o2", "Opening", 7),
      mk("m1", "Mentors", 12),
    ];
    const { handler, getSlides } = setup(initial);
    handler("o1", "Mentors");
    const next = getSlides()!;
    expect(next.map((s) => s.displayOrder)).toEqual([1, 2, 3]);
  });

  it("sets hasUnsavedChanges = true after a move", () => {
    const { handler, setHasUnsavedChanges } = setup([
      mk("o1", "Opening", 1),
      mk("m1", "Mentors", 2),
    ]);
    handler("o1", "Mentors");
    expect(setHasUnsavedChanges).toHaveBeenCalledWith(true);
  });

  it("fires toast.success with the target section name", () => {
    const { handler, toastSuccess } = setup([
      mk("o1", "Opening", 1),
      mk("m1", "Mentors", 2),
    ]);
    handler("o1", "Mentors");
    expect(toastSuccess).toHaveBeenCalledWith("Moved to Mentors");
  });

  it("supports moving to an orphan section (places after canonical sections)", () => {
    // Orphan target: "Custom Crew" is not in SLIDE_SECTIONS. The slide
    // should still move; the orphan section ranks last alphabetically.
    const initial = [
      mk("o1", "Opening", 1),
      mk("m1", "Mentors", 2),
    ];
    const { handler, getSlides } = setup(initial);
    handler("o1", "Custom Crew");
    const next = getSlides()!;
    // Mentors (canonical) comes before Custom Crew (orphan) in the output.
    expect(next.map((s) => s.id)).toEqual(["m1", "o1"]);
    expect(next.find((s) => s.id === "o1")!.section).toBe("Custom Crew");
  });
});
