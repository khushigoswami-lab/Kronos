import { describe, expect, it, vi } from "vitest";
import {
  parseRetainedLifetimeSponsorship,
  readRetainedLifetimeSponsorships,
} from "./retained-lifetime-sponsorships";

describe("readRetainedLifetimeSponsorships", () => {
  it("exactquery scope/order/projection", async () => {
    const mockFindMany = vi.fn().mockResolvedValue([
      { rawRowData: { lifetimeSponsorships: 12 } },
    ]);
    const tx = { rawActivityData: { findMany: mockFindMany } };

    const result = await readRetainedLifetimeSponsorships(tx, {
      chapterId: "chap-1",
      memberId: "mem-1",
      reportMonth: "2026-11",
    });

    expect(mockFindMany).toHaveBeenCalledTimes(1);
    expect(mockFindMany).toHaveBeenCalledWith({
      where: {
        chapterId: "chap-1",
        memberId: "mem-1",
        reportType: "MONTHLY",
        reportMonth: { lt: "2026-11" },
      },
      orderBy: { reportMonth: "desc" },
      select: { rawRowData: true },
    });
    expect(result).toEqual({ lifetimeSponsorships: 12 });
  });

  it("zero wins older12: legitimate 0 in latest prior month overrides older 12", async () => {
    const mockFindMany = vi.fn().mockResolvedValue([
      { rawRowData: { lifetimeSponsorships: 0 } },
      { rawRowData: { lifetimeSponsorships: 12 } },
    ]);
    const tx = { rawActivityData: { findMany: mockFindMany } };

    const result = await readRetainedLifetimeSponsorships(tx, {
      chapterId: "chap-1",
      memberId: "mem-1",
      reportMonth: "2026-11",
    });

    expect(result).toEqual({ lifetimeSponsorships: 0 });
  });

  it("missing later field seeks prior12: missing key or null/empty row seeks prior fact", async () => {
    const mockFindMany = vi.fn().mockResolvedValue([
      { rawRowData: { palmsBase: { referralsGiven: 4 } } },
      { rawRowData: null },
      { rawRowData: {} },
      { rawRowData: { lifetimeSponsorships: 12 } },
    ]);
    const tx = { rawActivityData: { findMany: mockFindMany } };

    const result = await readRetainedLifetimeSponsorships(tx, {
      chapterId: "chap-1",
      memberId: "mem-1",
      reportMonth: "2026-11",
    });

    expect(result).toEqual({ lifetimeSponsorships: 12 });
  });

  it("invalid negative/fraction/string ignored: skips invalid types and seeks prior 12", async () => {
    const mockFindMany = vi.fn().mockResolvedValue([
      { rawRowData: { lifetimeSponsorships: -1 } },
      { rawRowData: { lifetimeSponsorships: 12.5 } },
      { rawRowData: { lifetimeSponsorships: "12" } },
      { rawRowData: { lifetimeSponsorships: "bad" } },
      { rawRowData: { lifetimeSponsorships: Number.NaN } },
      { rawRowData: { lifetimeSponsorships: Number.POSITIVE_INFINITY } },
      { rawRowData: { lifetimeSponsorships: null } },
      { rawRowData: { lifetimeSponsorships: true } },
      { rawRowData: { lifetimeSponsorships: [12] } },
      { rawRowData: { lifetimeSponsorships: 12 } },
    ]);
    const tx = { rawActivityData: { findMany: mockFindMany } };

    const result = await readRetainedLifetimeSponsorships(tx, {
      chapterId: "chap-1",
      memberId: "mem-1",
      reportMonth: "2026-11",
    });

    expect(result).toEqual({ lifetimeSponsorships: 12 });
  });

  it("no available fact gives {}: returns empty object when empty, null, or only invalid", async () => {
    const emptyTx = { rawActivityData: { findMany: vi.fn().mockResolvedValue([]) } };
    expect(
      await readRetainedLifetimeSponsorships(emptyTx, {
        chapterId: "chap-1",
        memberId: "mem-1",
        reportMonth: "2026-11",
      }),
    ).toEqual({});

    const invalidTx = {
      rawActivityData: {
        findMany: vi.fn().mockResolvedValue([
          { rawRowData: null },
          { rawRowData: {} },
          { rawRowData: { lifetimeSponsorships: -3 } },
          { rawRowData: { lifetimeSponsorships: "text" } },
          { rawRowData: { lifetimeSponsorships: 4.2 } },
        ]),
      },
    };
    const invalidResult = await readRetainedLifetimeSponsorships(invalidTx, {
      chapterId: "chap-1",
      memberId: "mem-1",
      reportMonth: "2026-11",
    });
    expect(invalidResult).toEqual({});
    expect("lifetimeSponsorships" in invalidResult).toBe(false);
  });

  it("monthly facts never copied: never returns monthly sponsorships, attendance, or other row keys", async () => {
    const onlyMonthlyTx = {
      rawActivityData: {
        findMany: vi.fn().mockResolvedValue([
          {
            rawRowData: {
              monthlySponsorships: 7,
              sponsorships: 7,
              attendanceCount: 4,
              attendanceRate: 100,
              palmsBase: { referralsGiven: 4 },
              slipsDraft: { oneToOnes: 3 },
              customKey: "test",
            },
          },
        ]),
      },
    };
    expect(
      await readRetainedLifetimeSponsorships(onlyMonthlyTx, {
        chapterId: "chap-1",
        memberId: "mem-1",
        reportMonth: "2026-11",
      }),
    ).toEqual({});

    const siblingKeysTx = {
      rawActivityData: {
        findMany: vi.fn().mockResolvedValue([
          {
            rawRowData: {
              lifetimeSponsorships: 12,
              monthlySponsorships: 7,
              sponsorships: 7,
              palmsBase: { referralsGiven: 4 },
              customKey: "test",
            },
          },
        ]),
      },
    };
    const siblingResult = await readRetainedLifetimeSponsorships(siblingKeysTx, {
      chapterId: "chap-1",
      memberId: "mem-1",
      reportMonth: "2026-11",
    });
    expect(siblingResult).toEqual({ lifetimeSponsorships: 12 });
    expect(Object.keys(siblingResult)).toEqual(["lifetimeSponsorships"]);
  });

  it("descending order traversal respects latest prior month over earlier months", async () => {
    const tx = {
      rawActivityData: {
        findMany: vi.fn().mockResolvedValue([
          { rawRowData: { lifetimeSponsorships: "ignore-me" } },
          { rawRowData: { lifetimeSponsorships: 5 } },
          { rawRowData: { lifetimeSponsorships: 12 } },
        ]),
      },
    };
    const res = await readRetainedLifetimeSponsorships(tx, {
      chapterId: "c",
      memberId: "m",
      reportMonth: "2026-11",
    });
    expect(res).toEqual({ lifetimeSponsorships: 5 });
  });
});

describe("parseRetainedLifetimeSponsorship", () => {
  it("preserves legitimate 0 and normalizes -0", () => {
    expect(parseRetainedLifetimeSponsorship({ lifetimeSponsorships: 0 })).toBe(0);
    expect(parseRetainedLifetimeSponsorship({ lifetimeSponsorships: -0 })).toBe(0);
  });

  it("accepts valid positive safe integers", () => {
    expect(parseRetainedLifetimeSponsorship({ lifetimeSponsorships: 1 })).toBe(1);
    expect(parseRetainedLifetimeSponsorship({ lifetimeSponsorships: 12 })).toBe(12);
  });

  it("rejects negatives, fractions, strings, non-finite and non-object inputs", () => {
    expect(parseRetainedLifetimeSponsorship({ lifetimeSponsorships: -1 })).toBeNull();
    expect(parseRetainedLifetimeSponsorship({ lifetimeSponsorships: 1.5 })).toBeNull();
    expect(parseRetainedLifetimeSponsorship({ lifetimeSponsorships: "12" })).toBeNull();
    expect(parseRetainedLifetimeSponsorship({ lifetimeSponsorships: "" })).toBeNull();
    expect(parseRetainedLifetimeSponsorship({ lifetimeSponsorships: Number.NaN })).toBeNull();
    expect(parseRetainedLifetimeSponsorship({ lifetimeSponsorships: Number.POSITIVE_INFINITY })).toBeNull();
    expect(parseRetainedLifetimeSponsorship({ lifetimeSponsorships: null })).toBeNull();
    expect(parseRetainedLifetimeSponsorship(null)).toBeNull();
    expect(parseRetainedLifetimeSponsorship(undefined)).toBeNull();
    expect(parseRetainedLifetimeSponsorship({})).toBeNull();
    expect(parseRetainedLifetimeSponsorship([])).toBeNull();
    expect(parseRetainedLifetimeSponsorship({ otherField: 12 })).toBeNull();
  });
});
