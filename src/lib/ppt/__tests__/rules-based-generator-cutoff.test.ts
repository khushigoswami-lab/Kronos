// R14 / MR-C — Cutoff filter in buildRulesBasedSlides.
//
// When the optional `cutoff` parameter is provided to buildRulesBasedSlides,
// every prisma.rawActivityData.{findFirst,findMany} call must add the filter
// `importedAt: { lt: cutoff }` to its `where` clause. When cutoff is undefined,
// the existing query semantics are preserved (no `importedAt` key on where).
//
// There are 6 rawActivityData query sites in src/lib/ppt/generators/rules-based.ts:
//   1. latestRaw   — findFirst, where: { reportType: "MONTHLY" }
//   2. rows        — findMany,  where: { reportType: "MONTHLY", reportMonth }
//   3. palmsRows   — findMany,  where: { chapterId, reportType: "MONTHLY", reportMonth, member: { status: "ACTIVE" } }
//   4. slipsRows   — findMany,  where: { chapterId, reportType: "SLIPS_AUDIT", memberId: { in } }
//   5. champRows   — findMany,  where: { chapterId, reportType: "MONTHLY", reportMonth, member: { status: "ACTIVE" } }
//   6. latestRawData — findMany, where: { chapterId, reportMonth, reportType: "MONTHLY" }
//
// All upstream helpers are mocked to no-op so the test exercises only the
// query construction logic in the generator.

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

// Mock prisma BEFORE importing the module under test.
vi.mock("@/lib/prisma", () => ({
  prisma: {
    rawActivityData: { findFirst: vi.fn(), findMany: vi.fn() },
    monthlyScore: { findFirst: vi.fn(), findMany: vi.fn() },
    slideDefinition: { findUnique: vi.fn() },
    chapterAudioTrack: { findUnique: vi.fn() },
    chapterDesignation: { findMany: vi.fn() },
    member: { findMany: vi.fn() },
    chapter: { findUnique: vi.fn() },
    roleSlideMapping: { findFirst: vi.fn() },
  },
}));

// Stub the helpers so they don't pull in their own Prisma calls / side effects.
vi.mock("@/lib/ppt/seating-members", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/ppt/seating-members")>()),
  loadPublishedSeatingMembers: vi.fn().mockResolvedValue([]),
}));

vi.mock("@/lib/ppt/resolve-category-subtitle", () => ({
  resolveCategorySubtitle: vi.fn().mockReturnValue(""),
}));

vi.mock("@/lib/ppt/rules/consecutive-green-members", () => ({
  filterConsecutiveGreenMembers: vi.fn().mockReturnValue([]),
}));

vi.mock("@/lib/ppt/rules/previous-calendar-month", () => ({
  previousCalendarMonth: vi.fn().mockReturnValue("2026-04"),
}));

vi.mock("@/lib/ppt/rules/top-by-metric", () => ({
  topByMetric: vi.fn().mockReturnValue([]),
}));

vi.mock("@/lib/ppt/rules/photo-ring-color", () => ({
  colorStatusToHex: vi.fn().mockReturnValue(null),
  prevMonthKeyFromMeetingDate: vi.fn().mockReturnValue("2026-04"),
}));

vi.mock("@/lib/ppt/interleave-positions.mjs", () => ({
  computeInterleavedPositions: vi.fn().mockReturnValue([]),
}));

vi.mock("@/lib/ppt/generators/birthdays.mjs", () => ({
  generateBirthdaySlides: vi.fn().mockResolvedValue(null),
}));

import { prisma } from "@/lib/prisma";
import { buildRulesBasedSlides } from "../generators/rules-based";
import type { MemberForSlide, SlideData } from "../types";

const CHAPTER_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";

beforeEach(() => {
  vi.clearAllMocks();
  // The club-tier read is keyed by the chapter's CURRENT PERIOD month (the month of its next meeting),
  // which comes from the clock. Pin it to Tue 12 May 2026 (Kronos meeting Wed 13 May) so it is "2026-05".
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-05-12T04:30:00Z"));
  // Defaults: every read returns empty / null. Just enough for the generator
  // to walk through all 6 query sites without crashing.
  vi.mocked(prisma.rawActivityData.findFirst).mockResolvedValue({
    reportMonth: "2026-04",
  } as never);
  vi.mocked(prisma.rawActivityData.findMany).mockResolvedValue([] as never);
  vi.mocked(prisma.monthlyScore.findFirst).mockResolvedValue({
    month: "2026-04",
  } as never);
  vi.mocked(prisma.monthlyScore.findMany).mockResolvedValue([] as never);
  vi.mocked(prisma.slideDefinition.findUnique).mockResolvedValue(null as never);
  vi.mocked(prisma.chapterAudioTrack.findUnique).mockResolvedValue(null as never);
  vi.mocked(prisma.chapterDesignation.findMany).mockResolvedValue([] as never);
  vi.mocked(prisma.roleSlideMapping.findFirst).mockResolvedValue(null as never);
  // The period month and the weekly SLIPS_AUDIT read (slides 83-86) hang off the chapter row and
  // the ACTIVE member ids; without both the generator returns early / skips that query.
  vi.mocked(prisma.chapter.findUnique).mockResolvedValue({
    meetingDay: "WEDNESDAY",
    timezone: "Asia/Kolkata",
    slipCutoffTimeOfDay: "21:30",
  } as never);
  vi.mocked(prisma.member.findMany).mockResolvedValue([{ id: "m1" }] as never);
});

afterEach(() => {
  vi.useRealTimers();
});

// Helper: stub out a synthetic "weekly member" so the weekly-presentation
// block (which contains query sites #1 and #2) actually runs. Without at
// least one weekly member, buildRulesBasedSlides skips both.
function makeMember(id: string): MemberForSlide {
  return {
    id,
    firstName: "Test",
    lastName: id,
    company: "",
    category: "",
    status: "ACTIVE",
    profile: null,
  } as unknown as MemberForSlide;
}

function makeClubRow(memberId: string, lifetimeSponsorships: number) {
  return {
    memberId,
    rawRowData: { lifetimeSponsorships },
    member: {
      firstName: "Member",
      lastName: String(lifetimeSponsorships),
      company: `Company ${lifetimeSponsorships}`,
      category: "",
      profile: null,
    },
  };
}

describe("buildRulesBasedSlides — R14 cutoff filter", () => {
  it("no cutoff: every rawActivityData query has where WITHOUT importedAt", async () => {
    const slides: Record<string, SlideData> = {};
    const members = [makeMember("m1")];

    await buildRulesBasedSlides(
      slides,
      CHAPTER_ID,
      members,
      { meetingDate: "2026-05-13" },
      members, // seatingMembers — non-null so weekly block runs
      // no cutoff
    );

    // Total 6 calls across findFirst + findMany
    const findFirstCalls = vi.mocked(prisma.rawActivityData.findFirst).mock.calls;
    const findManyCalls = vi.mocked(prisma.rawActivityData.findMany).mock.calls;
    expect(findFirstCalls.length).toBe(1);
    expect(findManyCalls.length).toBe(5);

    // Assert none of them have `importedAt` in their where clause
    for (const call of findFirstCalls) {
      const arg = call[0]!;
      expect(arg.where).toBeDefined();
      expect((arg.where as Record<string, unknown>).importedAt).toBeUndefined();
    }
    for (const call of findManyCalls) {
      const arg = call[0]!;
      expect(arg.where).toBeDefined();
      expect((arg.where as Record<string, unknown>).importedAt).toBeUndefined();
    }
  });

  it("with cutoff: every rawActivityData query gets importedAt: { lt: cutoff }", async () => {
    const slides: Record<string, SlideData> = {};
    const members = [makeMember("m1")];
    const cutoff = new Date("2026-05-12T16:00:00Z");

    await buildRulesBasedSlides(
      slides,
      CHAPTER_ID,
      members,
      { meetingDate: "2026-05-13" },
      members,
      cutoff,
    );

    const findFirstCalls = vi.mocked(prisma.rawActivityData.findFirst).mock.calls;
    const findManyCalls = vi.mocked(prisma.rawActivityData.findMany).mock.calls;
    expect(findFirstCalls.length).toBe(1);
    expect(findManyCalls.length).toBe(5);

    const whereFromFirst = (i: number) =>
      findFirstCalls[i]![0]!.where as Record<string, unknown>;
    const whereFromMany = (i: number) =>
      findManyCalls[i]![0]!.where as Record<string, unknown>;

    // findFirst (query #1 — latestRaw)
    {
      const where = whereFromFirst(0);
      expect(where.importedAt).toEqual({ lt: cutoff });
      // Preserved filter:
      expect(where.reportType).toBe("MONTHLY");
    }

    // findMany #1 (query #2 — slipsMap rows)
    {
      const where = whereFromMany(0);
      expect(where.importedAt).toEqual({ lt: cutoff });
      expect(where.reportType).toBe("MONTHLY");
      expect(where.reportMonth).toBe("2026-04");
    }

    // findMany #2 (query #3 — palmsRows)
    {
      const where = whereFromMany(1);
      expect(where.importedAt).toEqual({ lt: cutoff });
      expect(where.chapterId).toBe(CHAPTER_ID);
      expect(where.reportType).toBe("MONTHLY");
      expect(where.reportMonth).toBe("2026-04");
      expect(where.member).toEqual({ status: "ACTIVE" });
    }

    // findMany #3 (query #4 — slipsRows / SLIPS_AUDIT)
    {
      const where = whereFromMany(2);
      expect(where.importedAt).toEqual({ lt: cutoff });
      expect(where.chapterId).toBe(CHAPTER_ID);
      expect(where.reportType).toBe("SLIPS_AUDIT");
      expect(where.memberId).toEqual({ in: ["m1"] });
    }

    // findMany #4 (query #5 — champRows)
    {
      const where = whereFromMany(3);
      expect(where.importedAt).toEqual({ lt: cutoff });
      expect(where.chapterId).toBe(CHAPTER_ID);
      expect(where.reportType).toBe("MONTHLY");
      expect(where.reportMonth).toBe("2026-04");
      expect(where.member).toEqual({ status: "ACTIVE" });
    }

    // findMany #5 (query #6 — latestRawData / club tiers)
    {
      const where = whereFromMany(4);
      expect(where.importedAt).toEqual({ lt: cutoff });
      expect(where.chapterId).toBe(CHAPTER_ID);
      expect(where.reportMonth).toBe("2026-05"); // period month, not the previous calendar month
      expect(where.reportType).toBe("MONTHLY");
    }
  });

  it("cutoff value is forwarded verbatim (Date instance identity preserved)", async () => {
    const slides: Record<string, SlideData> = {};
    const members = [makeMember("m1")];
    const cutoff = new Date("2026-05-12T16:00:00Z");

    await buildRulesBasedSlides(
      slides,
      CHAPTER_ID,
      members,
      { meetingDate: "2026-05-13" },
      members,
      cutoff,
    );

    const findManyCalls = vi.mocked(prisma.rawActivityData.findMany).mock.calls;
    for (const call of findManyCalls) {
      const arg = call[0]!;
      const where = arg.where as { importedAt?: { lt: Date } };
      expect(where.importedAt).toBeDefined();
      // Identity check — should be the exact same Date object, not a clone.
      expect(where.importedAt!.lt).toBe(cutoff);
    }
    const findFirstWhere = vi.mocked(prisma.rawActivityData.findFirst).mock
      .calls[0]![0]!.where as { importedAt?: { lt: Date } };
    expect(findFirstWhere.importedAt!.lt).toBe(cutoff);
  });

  it("routes 17, 18, 23, and 24 to exclusive ordered Diamond slides", async () => {
    const clubRows = [
      makeClubRow("member-12", 12),
      makeClubRow("member-17", 17),
      makeClubRow("member-18", 18),
      makeClubRow("member-23", 23),
      makeClubRow("member-24", 24),
    ];
    const findMany = vi.mocked(prisma.rawActivityData.findMany);
    findMany.mockReset();
    findMany
      .mockResolvedValueOnce([] as never)
      .mockResolvedValueOnce([] as never)
      .mockResolvedValueOnce([] as never)
      .mockResolvedValueOnce([] as never)
      .mockResolvedValueOnce(clubRows as never);

    const slides: Record<string, SlideData> = {};
    const members = [makeMember("weekly-member")];
    await buildRulesBasedSlides(
      slides,
      CHAPTER_ID,
      members,
      { meetingDate: "2026-05-13" },
      members,
    );

    const names = (slideKey: string) =>
      (slides[slideKey] as { people: Array<{ name: string }> }).people.map(
        (person) => person.name,
      );

    expect(slides.slide_20_double_diamond_club.title).toBe("Double Diamond Club Members");
    expect(names("slide_20_double_diamond_club")).toEqual(["Member 17", "Member 12"]);
    expect(slides.slide_20a_triple_diamond_club.title).toBe("Triple Diamond Club");
    expect(names("slide_20a_triple_diamond_club")).toEqual(["Member 23", "Member 18"]);
    expect(slides.slide_20b_four_diamonds_club.title).toBe("Four Diamonds Club");
    expect(names("slide_20b_four_diamonds_club")).toEqual(["Member 24"]);

    const allRenderedNames = [
      ...names("slide_20_double_diamond_club"),
      ...names("slide_20a_triple_diamond_club"),
      ...names("slide_20b_four_diamonds_club"),
    ];
    expect(new Set(allRenderedNames).size).toBe(allRenderedNames.length);
  });
});
