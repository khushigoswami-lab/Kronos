import { describe, test, expect } from "vitest";
import {
  clampToSlide,
  computeLogoHeightIn,
  clampBandHeightIn,
  clampTimerSizeIn,
} from "../brand-overlay-geometry";

describe("clampToSlide", () => {
  test("leaves an in-bounds position unchanged", () => {
    expect(clampToSlide(1, 1, 2, 1)).toEqual({ x: 1, y: 1 });
  });
  test("clamps negative x/y to 0", () => {
    expect(clampToSlide(-5, -5, 2, 1)).toEqual({ x: 0, y: 0 });
  });
  test("clamps x/y so the element stays fully on the 13.333x7.5in slide", () => {
    expect(clampToSlide(20, 20, 2, 1)).toEqual({ x: 11.333, y: 6.5 });
  });
});

describe("computeLogoHeightIn", () => {
  test("derives height from the asset's real aspect ratio", () => {
    expect(computeLogoHeightIn(2.0, { width: 400, height: 200 })).toBe(1.0); // 2:1
  });
  test("falls back to a square when dimensions are unknown", () => {
    expect(computeLogoHeightIn(1.5, undefined)).toBe(1.5);
  });
});

describe("clampBandHeightIn", () => {
  test("leaves an in-range height unchanged", () => {
    expect(clampBandHeightIn(1.0)).toBe(1.0);
  });
  test("clamps below the floor", () => {
    expect(clampBandHeightIn(0.02)).toBe(0.1);
  });
  test("clamps above the ceiling", () => {
    expect(clampBandHeightIn(10)).toBe(3.5);
  });
});

describe("clampTimerSizeIn", () => {
  test("leaves an in-range size unchanged", () => {
    expect(clampTimerSizeIn(1.2)).toBe(1.2);
  });
  test("clamps below the floor", () => {
    expect(clampTimerSizeIn(0.1)).toBe(0.3);
  });
  test("clamps above the ceiling", () => {
    expect(clampTimerSizeIn(5)).toBe(3.0);
  });
});
