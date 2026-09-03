import { describe, it, expect } from "vitest";
import {
  computeTargetBitrate,
  shouldCompress,
} from "../compress-video";

describe("shouldCompress threshold logic", () => {
  it("returns false for files <= 95 MB", () => {
    expect(shouldCompress(94 * 1024 * 1024)).toBe(false);
    expect(shouldCompress(95 * 1024 * 1024)).toBe(false);
  });

  it("returns true for files > 95 MB", () => {
    expect(shouldCompress(96 * 1024 * 1024)).toBe(true);
    expect(shouldCompress(500 * 1024 * 1024)).toBe(true);
  });

  it("handles edge of 0 / negative as false", () => {
    expect(shouldCompress(0)).toBe(false);
    expect(shouldCompress(-1)).toBe(false);
  });
});

describe("computeTargetBitrate", () => {
  it("computes target so output ~95 MB given duration but caps at 5 Mbps", () => {
    // 95 MB target, 60s duration => 95*8*1024*1024 / 60 ≈ 13.3 Mbps; cap to 5 Mbps
    expect(computeTargetBitrate(60)).toBeLessThanOrEqual(5_000_000);
  });

  it("for very long videos, target stays at the calculated value but never exceeds 5 Mbps", () => {
    expect(computeTargetBitrate(600)).toBeLessThanOrEqual(5_000_000);
  });

  it("for very short videos, target capped at 5 Mbps even if calculation suggests higher", () => {
    expect(computeTargetBitrate(10)).toBe(5_000_000);
  });

  it("for zero or negative durations, returns 5 Mbps cap (no divide-by-zero)", () => {
    expect(computeTargetBitrate(0)).toBe(5_000_000);
    expect(computeTargetBitrate(-5)).toBe(5_000_000);
  });

  it("for long videos uses the smaller computed value", () => {
    // 1000s -> 95*8*1024*1024 / 1000 ≈ 796_917 bps, well under 5 Mbps
    const v = computeTargetBitrate(1000);
    expect(v).toBeLessThan(1_000_000);
    expect(v).toBeGreaterThan(500_000);
  });
});
