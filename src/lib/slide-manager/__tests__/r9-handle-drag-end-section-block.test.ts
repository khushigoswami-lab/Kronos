/**
 * R9 / M29 — handleDragEnd re-flattens into section blocks and toasts on
 * cross-section drops.
 *
 * This test drives the pure builder buildHandleSectionBlockDragEnd, not the
 * full page.tsx component. We assert:
 *   1. After a cross-section drag, the resulting slides list has each
 *      section as a contiguous canonical-order block (no interleaving).
 *   2. setHasUnsavedChanges(true) is called.
 *   3. toast.success fires with "Moved to <section>".
 *   4. Same-section reorder does NOT fire the toast.
 *   5. Drops where computeDragEndUpdate returns null are no-ops.
 */
import { describe, it, expect, vi } from "vitest";
import {
  buildHandleSectionBlockDragEnd,
  type SectionBlockSlide,
} from "../section-block-handlers";

interface TestSlide extends SectionBlockSlide {
  label: string;
}

function mk(
  id: string,
  section: string,
  displayOrder: number,
  label = id,
): TestSlide {
  return { id, section, displayOrder, label };
}

// Real canonical sections — Mentors comes after Opening in SLIDE_SECTIONS,
// and Closing comes after both. Three sections is the minimum to prove
// canonical-block enforcement.
function deck(): TestSlide[] {
  return [
    mk("o1", "Opening", 1),
    mk("o2", "Opening", 2),
    mk("m1", "Mentors", 3),
    mk("m2", "Mentors", 4),
    mk("c1", "Closing", 5),
  ];
}

function setup(initial: TestSlide[], configuredSections?: string[]) {
  let slides = initial;
  const setSlides = vi.fn((next: TestSlide[]) => {
    slides = next;
  });
  const setHasUnsavedChanges = vi.fn();
  const toastSuccess = vi.fn();
  const handler = buildHandleSectionBlockDragEnd<TestSlide>({
    getSlides: () => slides,
    setSlides,
    setHasUnsavedChanges,
    toastSuccess,
    configuredSections,
  });
  return {
    handler,
    setSlides,
    setHasUnsavedChanges,
    toastSuccess,
    getSlides: () => slides,
  };
}

describe("R9 buildHandleSectionBlockDragEnd — cross-section drop", () => {
  it("produces a section-clean localSlides where every section forms a contiguous canonical block", () => {
    // Setup: Opening, Mentors, Closing(2). Drop c1 onto m1 — c1 picks up
    // "Mentors" and lands at index 1. Without re-flatten the result would
    // be [o1, c1(Mentors), m1, c2] which interleaves Mentors with Closing.
    // The flatten must produce a clean canonical run.
    const initial: TestSlide[] = [
      mk("o1", "Opening", 1),
      mk("m1", "Mentors", 2),
      mk("c1", "Closing", 3),
      mk("c2", "Closing", 4),
    ];
    const { handler, setSlides, getSlides } = setup(initial);

    handler({ activeId: "c1", overId: "m1" });

    expect(setSlides).toHaveBeenCalledTimes(1);
    const next = getSlides();

    // Section-clean assertion: walk the array and verify each section
    // appears as a contiguous run, in canonical SLIDE_SECTIONS order.
    expect(next.map((s) => s.section)).toEqual([
      "Opening",
      "Mentors",
      "Mentors",
      "Closing",
    ]);
    // displayOrder is rewritten 1..N.
    expect(next.map((s) => s.displayOrder)).toEqual([1, 2, 3, 4]);
  });

  it("sets hasUnsavedChanges = true after a real reorder", () => {
    const { handler, setHasUnsavedChanges } = setup(deck());
    handler({ activeId: "o1", overId: "m1" });
    expect(setHasUnsavedChanges).toHaveBeenCalledWith(true);
  });

  it("fires toast.success with the new section name on cross-section drops", () => {
    const { handler, toastSuccess } = setup(deck());
    // o1 moves into Mentors (drops onto m1 which is Mentors).
    handler({ activeId: "o1", overId: "m1" });
    expect(toastSuccess).toHaveBeenCalledWith("Moved to Mentors");
  });
});

describe("R9 buildHandleSectionBlockDragEnd — no toast on same-section reorder", () => {
  it("does NOT fire toast when source and target sections are equal", () => {
    const initial: TestSlide[] = [
      mk("o1", "Opening", 1),
      mk("o2", "Opening", 2),
      mk("o3", "Opening", 3),
    ];
    const { handler, toastSuccess, setHasUnsavedChanges } = setup(initial);
    handler({ activeId: "o1", overId: "o3" });
    expect(initial.map((s) => s.id)).toEqual(["o1", "o2", "o3"]);
    expect(setHasUnsavedChanges).toHaveBeenCalledWith(true);
    expect(toastSuccess).not.toHaveBeenCalled();
  });
});

describe("chapter section flow and forward drops", () => {
  it("one down lands after its target and preserves configured section flow", () => {
    const { handler, getSlides } = setup([
      mk("c1", "Closing", 1), mk("o1", "Opening", 2), mk("o2", "Opening", 3),
    ], ["Closing", "Opening"]);
    handler({ activeId: "o1", overId: "o2" });
    expect(getSlides().map(s => s.id)).toEqual(["c1", "o2", "o1"]);
    expect(getSlides().map(s => s.displayOrder)).toEqual([1, 2, 3]);
  });

  it("two down lands at the target's original index", () => {
    const { handler, getSlides } = setup([
      mk("o1", "Opening", 1), mk("o2", "Opening", 2), mk("o3", "Opening", 3),
    ]);
    handler({ activeId: "o1", overId: "o3" });
    expect(getSlides().map(s => s.id)).toEqual(["o2", "o3", "o1"]);
  });
});

describe("R9 buildHandleSectionBlockDragEnd — no-op drops", () => {
  it("does NOT call setSlides when computeDragEndUpdate returns null", () => {
    const { handler, setSlides, setHasUnsavedChanges, toastSuccess } = setup(
      deck(),
    );
    // active === over -> no-op per computeDragEndUpdate.
    handler({ activeId: "o1", overId: "o1" });
    expect(setSlides).not.toHaveBeenCalled();
    expect(setHasUnsavedChanges).not.toHaveBeenCalled();
    expect(toastSuccess).not.toHaveBeenCalled();
  });

  it("does NOT call setSlides when localSlides is null (no server data yet)", () => {
    const setSlides = vi.fn();
    const setHasUnsavedChanges = vi.fn();
    const toastSuccess = vi.fn();
    const handler = buildHandleSectionBlockDragEnd<TestSlide>({
      getSlides: () => null,
      setSlides,
      setHasUnsavedChanges,
      toastSuccess,
    });
    handler({ activeId: "o1", overId: "m1" });
    expect(setSlides).not.toHaveBeenCalled();
    expect(setHasUnsavedChanges).not.toHaveBeenCalled();
    expect(toastSuccess).not.toHaveBeenCalled();
  });
});
