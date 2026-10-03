// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/prisma", () => ({
  prisma: {
    rawActivityData: { findMany: vi.fn() },
    chapter: { findUnique: vi.fn() },
    member: { findMany: vi.fn() },
    monthlyScore: { findFirst: vi.fn(), findMany: vi.fn() },
    memberProfile: { count: vi.fn() },
  },
}));

vi.mock("../rules/consecutive-green-members", () => ({
  filterConsecutiveGreenMembers: vi.fn().mockReturnValue([]),
}));
vi.mock("../rules/previous-calendar-month", () => ({
  previousCalendarMonth: vi.fn().mockReturnValue("2026-07"),
}));
vi.mock("../rules/top-by-metric", () => ({
  topByMetric: vi.fn().mockReturnValue([]),
}));

import { prisma } from "@/lib/prisma";
import { loadRulesBasedCounts } from "../rules-based-counts";

const CHAPTER_ID = "chapter-1";

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-10-01T12:00:00Z"));
  vi.mocked(prisma.chapter.findUnique).mockResolvedValue({
    meetingDay: "TUESDAY",
    timezone: "UTC",
    slipCutoffTimeOfDay: "09:00",
  } as never);
  vi.mocked(prisma.monthlyScore.findMany).mockResolvedValue([] as never);
  vi.mocked(prisma.rawActivityData.findMany).mockResolvedValue([] as never);
  vi.mocked(prisma.member.findMany).mockResolvedValue([] as never);
  vi.mocked(prisma.memberProfile.count).mockResolvedValue(0);
});

afterEach(() => vi.useRealTimers());

describe("loadRulesBasedCounts club tiers", () => {
  it("uses the chapter current traffic month rather than a global latest score", async () => {
    const result = await loadRulesBasedCounts(CHAPTER_ID);

    expect(result.latestMonth).toBe("2026-10");
    expect(prisma.monthlyScore.findFirst).not.toHaveBeenCalled();
    expect(prisma.rawActivityData.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({ chapterId: CHAPTER_ID, reportMonth: "2026-10" }),
    }));
  });

  it("partitions 4-5, 6-7, 8-11, 12-17, 18-23, and 24+ exclusively", async () => {
    vi.mocked(prisma.rawActivityData.findMany)
      .mockResolvedValueOnce(
        [4, 5, 6, 7, 8, 11, 12, 17, 18, 23, 24].map(
          (lifetimeSponsorships) => ({ rawRowData: { lifetimeSponsorships } }),
        ) as never,
      )
      .mockResolvedValue([] as never);

    await expect(loadRulesBasedCounts(CHAPTER_ID)).resolves.toMatchObject({
      silverClubMembers: 2,
      goldClubMembers: 2,
      vilfredoClubMembers: 2,
      doubleDiamondClubMembers: 2,
      tripleDiamondClub: 2,
      fourDiamondsClub: 1,
      clubTierNote: "",
    });

    const clubWhere = vi.mocked(prisma.rawActivityData.findMany).mock.calls[0][0]?.where;
    expect(clubWhere).not.toHaveProperty("member");
  });

  it.each([
    ["absent", {}],
    ["blank", { lifetimeSponsorships: "" }],
    ["non-numeric", { lifetimeSponsorships: "not-a-number" }],
    ["non-finite", { lifetimeSponsorships: Number.POSITIVE_INFINITY }],
  ])("keeps all counts at zero and requests a worker refresh when lifetime data is %s", async (_case, rawRowData) => {
    vi.mocked(prisma.rawActivityData.findMany)
      .mockResolvedValueOnce([{ rawRowData }] as never)
      .mockResolvedValue([] as never);

    await expect(loadRulesBasedCounts(CHAPTER_ID)).resolves.toMatchObject({
      silverClubMembers: 0,
      goldClubMembers: 0,
      vilfredoClubMembers: 0,
      doubleDiamondClubMembers: 0,
      tripleDiamondClub: 0,
      fourDiamondsClub: 0,
      clubTierNote: expect.stringMatching(/re-run worker fetch/),
    });
  });
});
