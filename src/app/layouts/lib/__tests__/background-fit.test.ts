import { describe, it, expect } from "vitest";
import { computeBackgroundFitRect } from "../background-fit";

describe("computeBackgroundFitRect", () => {
  it("fill always stretches to the full slide regardless of aspect ratio", () => {
    const r = computeBackgroundFitRect("fill", 13.333, 7.5, 400, 100);
    expect(r).toEqual({ x: 0, y: 0, w: 13.333, h: 7.5 });
  });

  it("cover crops a wider-than-slide image to fill height, centering horizontally", () => {
    // image aspect 4:1 (much wider than the 13.333:7.5 ≈ 1.78:1 slide)
    const r = computeBackgroundFitRect("cover", 13.333, 7.5, 400, 100);
    expect(r.h).toBeCloseTo(7.5, 5);
    expect(r.w).toBeGreaterThan(13.333); // overflows horizontally (cropped by slide bounds visually)
    expect(r.x).toBeLessThan(0); // centered — shifted left so the crop is centered
    expect(r.y).toBeCloseTo(0, 5);
  });

  it("cover crops a taller-than-slide image to fill width, centering vertically", () => {
    // image aspect 1:2 (much taller than the slide)
    const r = computeBackgroundFitRect("cover", 13.333, 7.5, 100, 200);
    expect(r.w).toBeCloseTo(13.333, 5);
    expect(r.h).toBeGreaterThan(7.5);
    expect(r.y).toBeLessThan(0);
    expect(r.x).toBeCloseTo(0, 5);
  });

  it("contain letterboxes a wider-than-slide image, centering vertically", () => {
    const r = computeBackgroundFitRect("contain", 13.333, 7.5, 400, 100);
    expect(r.w).toBeCloseTo(13.333, 5);
    expect(r.h).toBeLessThan(7.5);
    expect(r.y).toBeGreaterThan(0); // letterboxed — shifted down to center
    expect(r.x).toBeCloseTo(0, 5);
  });

  it("contain pillarboxes a taller-than-slide image, centering horizontally", () => {
    const r = computeBackgroundFitRect("contain", 13.333, 7.5, 100, 200);
    expect(r.h).toBeCloseTo(7.5, 5);
    expect(r.w).toBeLessThan(13.333);
    expect(r.x).toBeGreaterThan(0);
    expect(r.y).toBeCloseTo(0, 5);
  });

  it("falls back to fill when image dimensions are missing or zero", () => {
    const r = computeBackgroundFitRect("cover", 13.333, 7.5, 0, 0);
    expect(r).toEqual({ x: 0, y: 0, w: 13.333, h: 7.5 });
  });
});
