import { describe, test, expect } from "vitest";
import {
  computeDragEndUpdate,
  type DragSlide,
} from "../compute-drag-end-update";

function mk(
  id: string,
  displayOrder: number,
  section: string,
): DragSlide {
  return { id, displayOrder, section };
}

// Stage 1's repro recipe: Section A [a1, a2, S, a4, a5] (displayOrder 1-5)
// followed by Section B [b1, b2, b3] (displayOrder 6-8). The bug: dragging
// S onto b3 placed S AFTER b3 (deck end) instead of BEFORE b3.
function reproDeck(): DragSlide[] {
  return [
    mk("a1", 1, "A"),
    mk("a2", 2, "A"),
    mk("S", 3, "A"),
    mk("a4", 4, "A"),
    mk("a5", 5, "A"),
    mk("b1", 6, "B"),
    mk("b2", 7, "B"),
    mk("b3", 8, "B"),
  ];
}

describe("computeDragEndUpdate — no-ops", () => {
  test("returns null when active === over", () => {
    const slides = reproDeck();
    expect(computeDragEndUpdate(slides, "S", "S")).toBeNull();
  });

  test("returns null when activeId not found", () => {
    const slides = reproDeck();
    expect(computeDragEndUpdate(slides, "ghost", "b3")).toBeNull();
  });

  test("returns null when overId is an unknown item", () => {
    const slides = reproDeck();
    expect(computeDragEndUpdate(slides, "S", "ghost")).toBeNull();
  });
});

describe("computeDragEndUpdate — same-section reorder", () => {
  test("forward drag in same section (a2 -> a4 slot)", () => {
    // Same-section sorting lands at the target's original index.
    const slides = [
      mk("a1", 1, "A"),
      mk("a2", 2, "A"),
      mk("a3", 3, "A"),
      mk("a4", 4, "A"),
      mk("a5", 5, "A"),
    ];
    const next = computeDragEndUpdate(slides, "a2", "a4");
    expect(next).not.toBeNull();
    expect(next!.map((s) => s.id)).toEqual(["a1", "a3", "a4", "a2", "a5"]);
    // displayOrder must be renumbered 1..N.
    expect(next!.map((s) => s.displayOrder)).toEqual([1, 2, 3, 4, 5]);
  });

  test("one down swaps adjacent slides", () => {
    const slides = [mk("a1", 1, "A"), mk("a2", 2, "A"), mk("a3", 3, "A")];
    const next = computeDragEndUpdate(slides, "a1", "a2");
    expect(next!.map((s) => s.id)).toEqual(["a2", "a1", "a3"]);
    expect(slides.map((s) => s.id)).toEqual(["a1", "a2", "a3"]);
  });

  test("backward drag in same section (a4 -> a2 slot)", () => {
    const slides = [
      mk("a1", 1, "A"),
      mk("a2", 2, "A"),
      mk("a3", 3, "A"),
      mk("a4", 4, "A"),
      mk("a5", 5, "A"),
    ];
    const next = computeDragEndUpdate(slides, "a4", "a2");
    expect(next).not.toBeNull();
    expect(next!.map((s) => s.id)).toEqual(["a1", "a4", "a2", "a3", "a5"]);
    expect(next!.map((s) => s.displayOrder)).toEqual([1, 2, 3, 4, 5]);
  });
});

describe("computeDragEndUpdate — cross-section drags", () => {
  test("PRIMARY BUG REPRO: drag S onto b3 places S BEFORE b3 (not at deck end)", () => {
    // This is the fix: per Stage 1's spec, dropping S onto b3 must produce
    // [a1, a2, a4, a5, b1, b2, S, b3] with S.section === "B".
    const slides = reproDeck();
    const next = computeDragEndUpdate(slides, "S", "b3");
    expect(next).not.toBeNull();
    expect(next!.map((s) => s.id)).toEqual([
      "a1",
      "a2",
      "a4",
      "a5",
      "b1",
      "b2",
      "S",
      "b3",
    ]);
    const movedS = next!.find((s) => s.id === "S")!;
    expect(movedS.section).toBe("B");
    expect(next!.map((s) => s.displayOrder)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
  });

  test("backward cross-section drag: drag b3 onto a2", () => {
    const slides = reproDeck();
    const next = computeDragEndUpdate(slides, "b3", "a2");
    expect(next).not.toBeNull();
    expect(next!.map((s) => s.id)).toEqual([
      "a1",
      "b3",
      "a2",
      "S",
      "a4",
      "a5",
      "b1",
      "b2",
    ]);
    const movedB3 = next!.find((s) => s.id === "b3")!;
    expect(movedB3.section).toBe("A");
    expect(next!.map((s) => s.displayOrder)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
  });
});

describe("computeDragEndUpdate — section drop zone", () => {
  test("drop on empty section drop zone moves to end of that section", () => {
    const slides = reproDeck();
    const next = computeDragEndUpdate(slides, "a2", "section:B");
    expect(next).not.toBeNull();
    // a2 moves out of A and lands at the end of B (after b3).
    expect(next!.map((s) => s.id)).toEqual([
      "a1",
      "S",
      "a4",
      "a5",
      "b1",
      "b2",
      "b3",
      "a2",
    ]);
    const movedA2 = next!.find((s) => s.id === "a2")!;
    expect(movedA2.section).toBe("B");
    expect(next!.map((s) => s.displayOrder)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
  });

  test("drop on same section drop zone moves to end of that section", () => {
    const slides = reproDeck();
    const next = computeDragEndUpdate(slides, "a2", "section:A");
    expect(next).not.toBeNull();
    expect(next!.map((s) => s.id)).toEqual([
      "a1",
      "S",
      "a4",
      "a5",
      "a2",
      "b1",
      "b2",
      "b3",
    ]);
    const movedA2 = next!.find((s) => s.id === "a2")!;
    expect(movedA2.section).toBe("A");
  });

  test("returns null when dragging onto its own section drop zone is a no-op", () => {
    const slides = [mk("a1", 1, "A")];
    // Single-slide section: dropping onto section:A would land it where it
    // already is, so the helper should bail early to avoid a needless setState.
    expect(computeDragEndUpdate(slides, "a1", "section:A")).toBeNull();
  });

  test("drop on section drop zone for a brand-new section adds the section", () => {
    const slides = [mk("a1", 1, "A"), mk("a2", 2, "A")];
    const next = computeDragEndUpdate(slides, "a1", "section:B");
    expect(next).not.toBeNull();
    expect(next!.map((s) => s.id)).toEqual(["a2", "a1"]);
    expect(next!.find((s) => s.id === "a1")!.section).toBe("B");
  });
});
