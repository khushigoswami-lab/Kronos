import { describe, it, expect } from "vitest";
import {
  bandUpgradeDelta,
  monthsRemainingUntil,
  recommendMemberBandForCount,
  resolveSeatUpgradeBandId,
} from "@/lib/billing/proration";

describe("bandUpgradeDelta", () => {
  it("charges only the seat delta for remaining tenure fraction", () => {
    // 10 members × ₹10 × (3/6) = ₹50
    expect(bandUpgradeDelta(60, 70, 10, 3)).toBe(50);
  });

  it("charges the full delta when a full tenure remains", () => {
    expect(bandUpgradeDelta(60, 70, 10, 6)).toBe(100);
  });

  it("returns 0 when new band is not higher", () => {
    expect(bandUpgradeDelta(100, 50, 10, 6)).toBe(0);
    expect(bandUpgradeDelta(50, 50, 10, 6)).toBe(0);
  });
});

describe("monthsRemainingUntil", () => {
  it("returns full tenure when no renewal date", () => {
    expect(monthsRemainingUntil(null, new Date(), 6)).toBe(6);
  });

  it("returns full tenure when renewal is in the past", () => {
    const past = new Date(Date.now() - 10 * 24 * 60 * 60 * 1000);
    expect(monthsRemainingUntil(past, new Date(), 6)).toBe(6);
  });
});

describe("recommendMemberBandForCount", () => {
  it("picks the smallest band that covers the active count", () => {
    expect(recommendMemberBandForCount(95).id).toBe("91-100");
    expect(recommendMemberBandForCount(50).id).toBe("41-50");
    expect(recommendMemberBandForCount(51).id).toBe("51-60");
  });
});

describe("resolveSeatUpgradeBandId", () => {
  it("clamps a too-small requested band up to the covering band", () => {
    // 118 members need 111-120; paying for 51-60 must not stick
    expect(resolveSeatUpgradeBandId("51-60", 118)).toBe("111-120");
  });

  it("keeps a requested band that already covers headcount", () => {
    expect(resolveSeatUpgradeBandId("121-130", 118)).toBe("121-130");
  });

  it("keeps the exact recommended band", () => {
    expect(resolveSeatUpgradeBandId("111-120", 118)).toBe("111-120");
  });
});
