// @vitest-environment node
//
// R14 / MR-C: `loadRulesBasedCounts` accepts an optional `cutoff: Date` and,
// when provided, constrains every `RawActivityData` read to rows imported
// strictly before that timestamp. When omitted, no `importedAt` filter is
// added — preserving the existing slide-health / slide-numbering semantics.
//
// We mock prisma so we can inspect the exact `where` shape passed to each
// `rawActivityData.findMany` call. The internal `countConsecutiveGreen`
// helper hits `monthlyScore.findMany` (not RawActivityData), so we mock that
// to return an empty list — it short-circuits the helper to `0` without
// noise.
import { describe, test, expect, vi, beforeEach, afterEach } from "vitest";

vi.mock("@/lib/prisma", () => ({
  prisma: {
    rawActivityData: { findMany: vi.fn().mockResolvedValue([]) },
    member: { findMany: vi.fn().mockResolvedValue([]) },
    monthlyScore: {
      findFirst: vi.fn(),
      findMany: vi.fn().mockResolvedValue([]),
    },
    memberProfile: { count: vi.fn().mockResolvedValue(0) },
    chapter: { findUnique: vi.fn() },
  },
}));

vi.mock("../rules/consecutive-green-members", () => ({
  filterConsecutiveGreenMembers: vi.fn().mockReturnValue([]),
}));
vi.mock("../rules/previous-calendar-month", () => ({
  previousCalendarMonth: vi.fn().mockReturnValue("2026-04"),
}));
vi.mock("../rules/top-by-metric", () => ({
  topByMetric: vi.fn().mockReturnValue([]),
}));

import { prisma } from "@/lib/prisma";
import { loadRulesBasedCounts } from "../rules-based-counts";

const CHAPTER_ID = "chapter-1";
const LATEST_MONTH = "2026-05";

beforeEach(() => {
  vi.clearAllMocks();
  // Pin Tue 12 May 2026 (Kronos meeting Wed 13 May): the current period month is then "2026-05".
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-05-12T04:30:00Z"));
  // Defaults so the function doesn't bail at the latestMonth guard.
  // Cast: `findFirst` is typed against the full MonthlyScore row, but with
  // `select: { month: true }` the code only reads `.month`. We return a
  // partial here and cast to satisfy the strict mock signature.
  vi.mocked(prisma.monthlyScore.findFirst).mockResolvedValue({
    month: LATEST_MONTH,
  } as unknown as Awaited<ReturnType<typeof prisma.monthlyScore.findFirst>>);
  vi.mocked(prisma.monthlyScore.findMany).mockResolvedValue([]);
  vi.mocked(prisma.rawActivityData.findMany).mockResolvedValue([]);
  // The weekly SLIPS_AUDIT read (slides 83-86) only runs when the chapter has ACTIVE members.
  vi.mocked(prisma.member.findMany).mockResolvedValue([{ id: "m1" }] as never);
  // The period month comes from the chapter row and the clock, not from monthlyScore.
  vi.mocked(prisma.chapter.findUnique).mockResolvedValue({
    meetingDay: "WEDNESDAY",
    timezone: "Asia/Kolkata",
    slipCutoffTimeOfDay: "21:30",
  } as never);
  vi.mocked(prisma.memberProfile.count).mockResolvedValue(0);
});

afterEach(() => {
  vi.useRealTimers();
});

describe("loadRulesBasedCounts (R14 cutoff filter)", () => {
  test("no cutoff: no importedAt filter on any rawActivityData query", async () => {
    await loadRulesBasedCounts(CHAPTER_ID);

    const calls = vi.mocked(prisma.rawActivityData.findMany).mock.calls;
    // 4 queries: club-tier MONTHLY, palms MONTHLY (prev month),
    // SLIPS_AUDIT (weekly), champions MONTHLY (prev month).
    expect(calls).toHaveLength(4);
    for (const call of calls) {
      const where = call[0]?.where ?? {};
      expect(where).not.toHaveProperty("importedAt");
    }
  });

  test("with cutoff: importedAt: { lt: cutoff } added to every rawActivityData query", async () => {
    const cutoff = new Date("2026-05-12T16:00:00Z");
    await loadRulesBasedCounts(CHAPTER_ID, cutoff);

    const calls = vi.mocked(prisma.rawActivityData.findMany).mock.calls;
    expect(calls).toHaveLength(4);
    for (const call of calls) {
      const where = call[0]?.where as { importedAt?: { lt: Date } };
      expect(where.importedAt).toEqual({ lt: cutoff });
      // Identity-check: the exact Date instance flows through (not a copy).
      expect(where.importedAt?.lt).toBe(cutoff);
    }
  });

  test("with cutoff: existing filters on each query are preserved", async () => {
    const cutoff = new Date("2026-05-12T16:00:00Z");
    await loadRulesBasedCounts(CHAPTER_ID, cutoff);

    const calls = vi.mocked(prisma.rawActivityData.findMany).mock.calls;
    expect(calls).toHaveLength(4);

    // Query 0: club-tier MONTHLY (current latest month).
    const clubTierWhere = calls[0][0]?.where as Record<string, unknown>;
    expect(clubTierWhere).toMatchObject({
      chapterId: CHAPTER_ID,
      reportMonth: LATEST_MONTH,
      reportType: "MONTHLY",
      importedAt: { lt: cutoff },
    });

    // Query 1: PALMS referrals MONTHLY (previous calendar month, ACTIVE).
    const palmsWhere = calls[1][0]?.where as Record<string, unknown>;
    expect(palmsWhere).toMatchObject({
      chapterId: CHAPTER_ID,
      reportType: "MONTHLY",
      reportMonth: "2026-04",
      member: { status: "ACTIVE" },
      importedAt: { lt: cutoff },
    });

    // Query 2: SLIPS_AUDIT weekly stats (scoped to active member ids).
    const slipsWhere = calls[2][0]?.where as Record<string, unknown>;
    expect(slipsWhere).toMatchObject({
      chapterId: CHAPTER_ID,
      reportType: "SLIPS_AUDIT",
      importedAt: { lt: cutoff },
    });
    expect(slipsWhere).toHaveProperty("memberId");

    // Query 3: champions MONTHLY (previous calendar month, ACTIVE).
    const champWhere = calls[3][0]?.where as Record<string, unknown>;
    expect(champWhere).toMatchObject({
      chapterId: CHAPTER_ID,
      reportType: "MONTHLY",
      reportMonth: "2026-04",
      member: { status: "ACTIVE" },
      importedAt: { lt: cutoff },
    });
  });

  test("backward-compatible: legacy single-arg callers still compile and produce no importedAt filter", async () => {
    // Mirror how slide-health / slide-numbering call us today.
    const result = await loadRulesBasedCounts(CHAPTER_ID);
    expect(result.latestMonth).toBe(LATEST_MONTH);

    const calls = vi.mocked(prisma.rawActivityData.findMany).mock.calls;
    expect(calls.length).toBeGreaterThan(0);
    for (const call of calls) {
      const where = (call[0]?.where ?? {}) as Record<string, unknown>;
      expect(where).not.toHaveProperty("importedAt");
    }
  });

  test("no latestMonth: short-circuits with zeros and no rawActivityData reads", async () => {
    vi.mocked(prisma.chapter.findUnique).mockResolvedValueOnce(null);
    const cutoff = new Date("2026-05-12T16:00:00Z");
    const result = await loadRulesBasedCounts(CHAPTER_ID, cutoff);

    expect(result.latestMonth).toBeNull();
    expect(vi.mocked(prisma.rawActivityData.findMany)).not.toHaveBeenCalled();
  });
});
