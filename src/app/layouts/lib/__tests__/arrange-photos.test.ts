import { describe, it, expect } from "vitest";
import { arrangePhotosInBbox } from "../arrange-photos";

// Parity contract: TypeScript mirror of arrange_photos_in_bbox must produce
// the same results as the Python module (ppt-service/master_layout.py).
// Both are derived from _MULTI_PERSON_LAYOUT in templates_person.py:482-492.
//
// REF_BODY values are duplicated here intentionally — the test should fail
// loudly if the source-of-truth Python constants change without a sync.

const REF_BBOX = { x: 0.5, y: 1.35, w: 12.333, h: 4.96 };

// Expected positions copied from _MULTI_PERSON_LAYOUT for byte-equivalence
// verification. If this test fails after a Python tuning change, update
// both the Python table AND the arrange-photos.ts mirror together.
const EXPECTED: Record<number, ReadonlyArray<{ x: number; y: number; w: number; h: number }>> = {
  2: [
    { x: 2.0, y: 1.66, w: 3.03, h: 3.54 },
    { x: 8.303, y: 1.66, w: 3.03, h: 3.54 },
  ],
  4: [
    { x: 1.9, y: 2.36, w: 1.7, h: 2.13 },
    { x: 4.511, y: 2.36, w: 1.7, h: 2.13 },
    { x: 7.122, y: 2.36, w: 1.7, h: 2.13 },
    { x: 9.733, y: 2.36, w: 1.7, h: 2.13 },
  ],
  6: [
    { x: 1.9, y: 1.42, w: 1.43, h: 1.78 },
    { x: 5.952, y: 1.42, w: 1.43, h: 1.78 },
    { x: 10.004, y: 1.42, w: 1.43, h: 1.78 },
    { x: 1.9, y: 3.9, w: 1.43, h: 1.78 },
    { x: 5.952, y: 3.9, w: 1.43, h: 1.78 },
    { x: 10.004, y: 3.9, w: 1.43, h: 1.78 },
  ],
};

describe("arrangePhotosInBbox", () => {
  it.each([2, 3, 4, 5, 6, 7, 8, 9, 10] as const)(
    "returns the right number of photos for count=%i",
    (count) => {
      const placed = arrangePhotosInBbox(REF_BBOX, count);
      expect(placed.length).toBe(count);
    },
  );

  it.each([2, 4, 6] as const)("matches the Python table at REF_BBOX for count=%i", (count) => {
    const placed = arrangePhotosInBbox(REF_BBOX, count);
    const want = EXPECTED[count];
    for (let i = 0; i < want.length; i += 1) {
      expect(placed[i].x).toBeCloseTo(want[i].x, 3);
      expect(placed[i].y).toBeCloseTo(want[i].y, 3);
      expect(placed[i].w).toBeCloseTo(want[i].w, 3);
      expect(placed[i].h).toBeCloseTo(want[i].h, 3);
    }
  });

  it("count=1 centers in bbox preserving the 2-person aspect ratio", () => {
    const placed = arrangePhotosInBbox({ x: 1, y: 1, w: 10, h: 5 }, 1);
    expect(placed.length).toBe(1);
    const cx = placed[0].x + placed[0].w / 2;
    const cy = placed[0].y + placed[0].h / 2;
    expect(cx).toBeCloseTo(6, 2);
    expect(cy).toBeCloseTo(3.5, 2);
  });

  it("count=11 throws (caller must paginate)", () => {
    expect(() => arrangePhotosInBbox(REF_BBOX, 11)).toThrow(/exceeds 10/);
  });

  it("circle shape clamps photos to a square", () => {
    const placed = arrangePhotosInBbox(REF_BBOX, 4, "circle");
    for (const p of placed) {
      expect(p.w).toBeCloseTo(p.h, 5);
    }
  });

  it("custom gap overrides the per-count default", () => {
    const placed = arrangePhotosInBbox(REF_BBOX, 4, "pill", 0.5);
    // Photos at row_x=1.9 (pw=1.7), spacing = pw + gap = 2.20
    expect(placed[1].x - placed[0].x).toBeCloseTo(2.2, 3);
  });

  it("scales linearly to a smaller bbox", () => {
    const placed = arrangePhotosInBbox(
      { x: 0.5, y: 1.35, w: 12.333 / 2, h: 4.96 / 2 },
      4,
    );
    // Photo width should be half the reference (1.7 / 2)
    expect(placed[0].w).toBeCloseTo(0.85, 3);
    expect(placed[0].h).toBeCloseTo(1.065, 3);
  });
});
