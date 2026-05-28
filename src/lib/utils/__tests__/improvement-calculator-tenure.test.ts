import { describe, it, expect } from "vitest";
import {
  getEffectiveMeetingsInPeriod,
  calculateImprovementOpportunities,
} from "../improvement-calculator";

describe("getEffectiveMeetingsInPeriod()", () => {
  it("returns 26 when monthlyScore is null", () => {
    expect(getEffectiveMeetingsInPeriod(null)).toBe(26);
  });

  it("returns 26 when monthlyScore is undefined", () => {
    expect(getEffectiveMeetingsInPeriod(undefined)).toBe(26);
  });

  it("returns 26 when meetingsInPeriod is null (legacy pre-backfill row)", () => {
    expect(getEffectiveMeetingsInPeriod({ meetingsInPeriod: null })).toBe(26);
  });

  it("returns 26 when meetingsInPeriod is undefined", () => {
    expect(getEffectiveMeetingsInPeriod({ meetingsInPeriod: undefined })).toBe(26);
  });

  it("returns 26 when meetingsInPeriod is 0", () => {
    expect(getEffectiveMeetingsInPeriod({ meetingsInPeriod: 0 })).toBe(26);
  });

  it("returns 26 when meetingsInPeriod is negative (defensive)", () => {
    expect(getEffectiveMeetingsInPeriod({ meetingsInPeriod: -5 })).toBe(26);
  });

  it("returns the actual value for a newly-inducted member (3 meetings)", () => {
    expect(getEffectiveMeetingsInPeriod({ meetingsInPeriod: 3 })).toBe(3);
  });

  it("returns the actual value for a partially-tenured member (8 meetings)", () => {
    expect(getEffectiveMeetingsInPeriod({ meetingsInPeriod: 8 })).toBe(8);
  });

  it("returns the actual value for a fully tenured member (26 meetings)", () => {
    expect(getEffectiveMeetingsInPeriod({ meetingsInPeriod: 26 })).toBe(26);
  });

  it("R15 Hard Rule #7: does NOT cap — 27 returns 27", () => {
    expect(getEffectiveMeetingsInPeriod({ meetingsInPeriod: 27 })).toBe(27);
  });

  it("R15 Hard Rule #7: does NOT cap — 30 returns 30 (extra training events)", () => {
    expect(getEffectiveMeetingsInPeriod({ meetingsInPeriod: 30 })).toBe(30);
  });
});

describe("calculateImprovementOpportunities — tenure-aware targets", () => {
  // A score-shaped object using the flat Prisma format.
  function makeScore(overrides: Record<string, unknown> = {}) {
    return {
      attendanceRate: 1,
      attendanceScore: 10,
      oneToOnePerWeek: 0,
      oneToOneScore: 0,
      ceuPerWeek: 0,
      ceuScore: 0,
      referralsPerWeek: 0, // ZERO referrals so we hit the bottom tier
      referralScore: 0,
      tyfcbRatio: 0,
      tyfcbScore: 0,
      visitorCount: 0,
      visitorScore: 0,
      sponsorCount: 0,
      sponsorScore: 0,
      ...overrides,
    };
  }

  it("for a 26-meeting (tenured) member: '+N more referrals' uses the full window", () => {
    const opps = calculateImprovementOpportunities(makeScore(), 26);
    const referral = opps.find((o) => o.metricName === "referral");
    expect(referral).toBeDefined();
    expect(referral!.steps.length).toBeGreaterThan(0);
    // Smallest step: "Give X referrals" — for a tenured 26-meeting window the
    // first non-zero tier requires ~13 referrals (0.5/wk threshold).
    const firstStep = referral!.steps[0];
    expect(firstStep.actionText).toMatch(/\d+/);
    expect(firstStep.actionText.toLowerCase()).toContain("referral");
  });

  it("for a 6-meeting (newly-inducted) member: targets are proportionally smaller", () => {
    const oppsTenured = calculateImprovementOpportunities(makeScore(), 26);
    const oppsNew = calculateImprovementOpportunities(makeScore(), 6);

    const referralTenured = oppsTenured.find((o) => o.metricName === "referral")!;
    const referralNew = oppsNew.find((o) => o.metricName === "referral")!;

    // Extract first numeric value from the action text of the first step.
    const numFromText = (s: string) => {
      const m = s.match(/(\d+)/);
      return m ? Number(m[1]) : NaN;
    };

    const tenuredCount = numFromText(referralTenured.steps[0].actionText);
    const newCount = numFromText(referralNew.steps[0].actionText);

    expect(Number.isFinite(tenuredCount)).toBe(true);
    expect(Number.isFinite(newCount)).toBe(true);
    // 6-meeting window should require strictly fewer referrals than the
    // 26-meeting window (the same per-week threshold, fewer meetings).
    expect(newCount).toBeLessThan(tenuredCount);
  });

  it("R15 Hard Rule #7: a 27-meeting member produces tier targets without cap", () => {
    const opps = calculateImprovementOpportunities(makeScore(), 27);
    const referral = opps.find((o) => o.metricName === "referral");
    expect(referral).toBeDefined();
    // Still produces actionable steps; no crash, no truncation.
    expect(referral!.steps.length).toBeGreaterThan(0);
  });
});
