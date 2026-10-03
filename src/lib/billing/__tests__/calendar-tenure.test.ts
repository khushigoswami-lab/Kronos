import { describe, expect, it } from "vitest";
import {
  FIXED_HALF_YEAR_ACTUAL_DAYS,
  getCalendarTenure,
  getCheckoutQuoteExpiry,
  prorateTenurePaise,
} from "../calendar-tenure";

describe("getCalendarTenure", () => {
  it("uses actual Oct–Mar days and includes the purchase day", () => {
    const tenure = getCalendarTenure(new Date("2026-10-03T10:00:00.000Z"));

    expect(tenure).toEqual({
      policy: FIXED_HALF_YEAR_ACTUAL_DAYS,
      startDate: "2026-10-01",
      endExclusiveDate: "2027-04-01",
      tenureDays: 182,
      remainingDays: 180,
    });
    expect(prorateTenurePaise(1_500_000, tenure.remainingDays, tenure.tenureDays)).toBe(1_483_516);
  });

  it.each([
    ["2026-11-01T06:00:00.000Z", 151, 1_244_505],
    ["2026-11-15T06:00:00.000Z", 137, 1_129_121],
  ])("uses the same current-period calculation for %s", (at, remainingDays, expectedPaise) => {
    const tenure = getCalendarTenure(new Date(at));

    expect(tenure).toMatchObject({ endExclusiveDate: "2027-04-01", tenureDays: 182, remainingDays });
    expect(prorateTenurePaise(1_500_000, tenure.remainingDays, tenure.tenureDays)).toBe(expectedPaise);
  });

  it("uses the IST date at boundaries, including a leap Oct–Mar tenure", () => {
    expect(getCalendarTenure(new Date("2026-03-31T18:29:59.000Z"))).toMatchObject({
      startDate: "2025-10-01", endExclusiveDate: "2026-04-01", remainingDays: 1,
    });
    expect(getCalendarTenure(new Date("2026-03-31T18:30:00.000Z"))).toMatchObject({
      startDate: "2026-04-01", endExclusiveDate: "2026-10-01", remainingDays: 183,
    });
    expect(getCalendarTenure(new Date("2027-10-01T00:00:00.000Z"))).toMatchObject({
      endExclusiveDate: "2028-04-01", tenureDays: 183, remainingDays: 183,
    });
  });
});

describe("prorateTenurePaise", () => {
  it("uses rational HALF_UP paise arithmetic", () => {
    expect(prorateTenurePaise(1, 1, 2)).toBe(1);
    expect(prorateTenurePaise(1, 1, 3)).toBe(0);
    expect(prorateTenurePaise(2, 1, 3)).toBe(1);
  });

  it("rejects non-integer or invalid day inputs", () => {
    expect(() => prorateTenurePaise(100, -1, 10)).toThrow(/remainingDays/i);
    expect(() => prorateTenurePaise(100, 11, 10)).toThrow(/remainingDays/i);
    expect(() => prorateTenurePaise(100.5, 1, 10)).toThrow(/integer/i);
  });
});

describe("getCheckoutQuoteExpiry", () => {
  it("expires at thirty minutes or the next IST midnight, whichever is earlier", () => {
    expect(getCheckoutQuoteExpiry(new Date("2026-10-03T10:00:00.000Z")).toISOString())
      .toBe("2026-10-03T10:30:00.000Z");
    expect(getCheckoutQuoteExpiry(new Date("2026-10-03T18:20:00.000Z")).toISOString())
      .toBe("2026-10-03T18:30:00.000Z");
  });
});
