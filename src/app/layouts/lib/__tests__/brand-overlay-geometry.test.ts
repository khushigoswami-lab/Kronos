import { describe, test, expect } from "vitest";
import {
  clampToSlide,
  computeLogoHeightIn,
  clampBandHeightIn,
  clampTimerSizeIn,
  pxToIn,
} from "../brand-overlay-geometry";

describe("pxToIn", () => {
  test("subtracts the slide origin before converting to inches", () => {
    // At 96 px/in with a stage origin of 150px, a node sitting at absolute
    // stage x=246px is 1in into the slide — NOT 2.5625in, which is what you'd
    // get by naively dividing the raw stage coordinate (246 / 96) without
    // subtracting the origin first. This is exactly the regression the logo
    // and timer drag/resize handlers had: they read node.x()/pxPerInch and
    // omitted the origin subtraction entirely.
    expect(pxToIn(246, 150, 96)).toBe(1);
  });
  test("with a zero origin, behaves like plain division", () => {
    expect(pxToIn(192, 0, 96)).toBe(2);
  });
  test("handles a negative/panned origin", () => {
    expect(pxToIn(50, -46, 96)).toBe(1);
  });
});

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
