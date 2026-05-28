import { describe, it, expect } from "vitest";
import { getThresholdInfo, getAllRemainingThresholds } from "../threshold-helpers";

const REFERRAL_THRESHOLDS = [
  { minValue: 0, maxValue: 0.5, score: 0, color: "#9e9e9e" },
  { minValue: 0.5, maxValue: 1, score: 5, color: "#f44336" },
  { minValue: 1, maxValue: 1.5, score: 15, color: "#ff9800" },
  { minValue: 1.5, maxValue: 999, score: 25, color: "#4caf50" },
];

describe("getActionableMessage (via getThresholdInfo) — tenure-aware count", () => {
  it("for a 26-meeting window: 'Give N referrals' uses 26 as denominator", () => {
    const info = getThresholdInfo(
      0, // currentRate (per-week)
      0,
      25,
      REFERRAL_THRESHOLDS,
      (v) => v.toFixed(2),
      26, // meetingsInPeriod (full tenure)
      "Referrals",
    );
    expect(info.nextThreshold).toBeTruthy();
    // 0.5 per week * 26 meetings = ceil(13) needed
    expect(info.nextThreshold).toMatch(/give\s+13.*referrals?/i);
  });

  it("for a 6-meeting window (newly inducted): 'Give 3 more refs', not 'Give 13'", () => {
    const info = getThresholdInfo(
      0,
      0,
      25,
      REFERRAL_THRESHOLDS,
      (v) => v.toFixed(2),
      6, // meetingsInPeriod (3-week tenure)
      "Referrals",
    );
    expect(info.nextThreshold).toBeTruthy();
    // 0.5 per week * 6 meetings = ceil(3) needed
    expect(info.nextThreshold).toMatch(/give\s+3.*referrals?/i);
  });

  it("for a 27-meeting window (R15 Hard Rule #7: no cap): uses 27 not 26", () => {
    const info = getThresholdInfo(
      0,
      0,
      25,
      REFERRAL_THRESHOLDS,
      (v) => v.toFixed(2),
      27,
      "Referrals",
    );
    expect(info.nextThreshold).toBeTruthy();
    // 0.5 per week * 27 = ceil(13.5) = 14
    expect(info.nextThreshold).toMatch(/give\s+14.*referrals?/i);
  });
});

describe("getAllRemainingThresholds — tenure-aware count for each step", () => {
  it("threads meetingsInPeriod through to all step messages", () => {
    const steps = getAllRemainingThresholds(
      "Referrals",
      0, // currentRate (per-week)
      0,
      REFERRAL_THRESHOLDS,
      6, // meetingsInPeriod
      10,
    );
    expect(steps.length).toBeGreaterThan(0);
    // Every step's message should be sized to a 6-meeting window, not 26.
    for (const step of steps) {
      expect(step.message).not.toMatch(/give\s+(?:13|2[0-9])\s+referrals?/i);
    }
  });
});
