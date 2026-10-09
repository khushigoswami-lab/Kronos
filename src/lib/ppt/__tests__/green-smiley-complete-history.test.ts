// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/prisma", () => ({
  prisma: {
    chapter: { findUnique: vi.fn() },
    rawActivityData: { findMany: vi.fn() },
    monthlyScore: { findMany: vi.fn() },
    member: { findMany: vi.fn() },
    memberProfile: { count: vi.fn() },
    roleSlideMapping: { findFirst: vi.fn() },
  },
}));
// Birthdays are an unrelated data source; the streak filter and card builders stay real.
vi.mock("../generators/birthdays.mjs", () => ({ generateBirthdaySlides: vi.fn() }));

import { prisma } from "@/lib/prisma";
import { buildRulesBasedSlides } from "../generators/rules-based";
import { loadRulesBasedCounts } from "../rules-based-counts";
import { RULES_BASED_MAP } from "../slide-health.mjs";
import type { SlideData } from "../types";

const CHAPTER_ID = "fictional-f10-chapter";
const PRIOR_THREE = ["2026-09", "2026-08", "2026-07"];
const PRIOR_FIVE = ["2026-09", "2026-08", "2026-07", "2026-06", "2026-05"];

function member(id: string, firstName: string, status = "ACTIVE", displayFirstName: string | null = null) {
  return {
    id, firstName, lastName: "Fixture", status,
    company: `${id} Legacy Company`, category: "Fixture Category",
    profile: {
      companyName: `${id} Company`, presentingCategory: "Fictional Category", bniCategory: null,
      memberPhotoUrl: null, displayFirstName, displayLastName: null,
    },
  };
}

type FixtureMember = ReturnType<typeof member>;
type ScoreRow = {
  chapterId: string; month: string; memberId: string; totalScore: number;
  colorStatus: string; member: FixtureMember;
};
type ScoreQuery = {
  where?: {
    chapterId?: string; colorStatus?: string; member?: { status?: string };
    month?: string | { in?: string[]; lt?: string };
  };
  distinct?: string | string[]; orderBy?: { month?: "asc" | "desc" };
  take?: number; select?: Record<string, unknown>;
};
let scoreRows: ScoreRow[];

function history(person: FixtureMember, months: string[], scores: number[] = [], chapterId = CHAPTER_ID): ScoreRow[] {
  return months.map((month, index) => ({
    chapterId, month, memberId: person.id, totalScore: scores[index] ?? 90, colorStatus: "GREEN", member: person,
  }));
}

// An independent model of the Prisma operations used here. It never supplies
// "expected months" itself: changing the production window changes the result.
function queryScores(query: ScoreQuery = {}) {
  const where = query.where ?? {};
  let rows = scoreRows.filter((row) => {
    if (where.chapterId && row.chapterId !== where.chapterId) return false;
    if (where.colorStatus && row.colorStatus !== where.colorStatus) return false;
    if (where.member?.status && row.member.status !== where.member.status) return false;
    if (typeof where.month === "string") return row.month === where.month;
    if (where.month?.in && !where.month.in.includes(row.month)) return false;
    if (where.month?.lt && row.month >= where.month.lt) return false;
    return true;
  });
  if (query.orderBy?.month) {
    const direction = query.orderBy.month === "desc" ? -1 : 1;
    rows = [...rows].sort((left, right) => direction * left.month.localeCompare(right.month));
  }
  const distinct = typeof query.distinct === "string" ? [query.distinct] : query.distinct;
  if (distinct) {
    const seen = new Set<string>();
    rows = rows.filter((row) => {
      const key = JSON.stringify(distinct.map((field) => row[field as keyof ScoreRow]));
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }
  if (query.take !== undefined) rows = rows.slice(0, query.take);
  return rows.map((row) => Object.fromEntries(
    Object.keys(query.select ?? row).map((field) => [field, row[field as keyof ScoreRow]]),
  ));
}

async function generateAndCount() {
  const slides: Record<string, SlideData> = {};
  await buildRulesBasedSlides(slides, CHAPTER_ID, [], { meetingDate: "2026-10-14" }, []);
  const counts = await loadRulesBasedCounts(CHAPTER_ID);
  const people = (slides.slide_21_green_smiley?.people ?? []) as Array<{ name: string; company: string }>;
  expect(counts.greenSmiley).toBe(people.length);
  expect(RULES_BASED_MAP.slide_21_green_smiley(counts).count).toBe(people.length);
  expect(RULES_BASED_MAP.slide_21b_5_consecutive_months(counts).count).toBe(counts.fiveConsecutiveGreen);
  return { slides, people, counts };
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-10-09T06:00:00Z"));
  vi.spyOn(console, "warn").mockImplementation(() => {});
  scoreRows = [];
  vi.mocked(prisma.chapter.findUnique).mockResolvedValue({
    meetingDay: "WEDNESDAY", timezone: "Asia/Kolkata", slipCutoffTimeOfDay: "21:30",
  } as never);
  vi.mocked(prisma.monthlyScore.findMany).mockImplementation((async (args: ScoreQuery) => queryScores(args)) as never);
  vi.mocked(prisma.rawActivityData.findMany).mockResolvedValue([]);
  vi.mocked(prisma.member.findMany).mockResolvedValue([]);
  vi.mocked(prisma.memberProfile.count).mockResolvedValue(0);
  vi.mocked(prisma.roleSlideMapping.findFirst).mockResolvedValue(null);
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("F10 complete calendar history and active membership", () => {
  it("does not substitute June for missing August and names the missing month", async () => {
    scoreRows = history(member("gap", "Gap"), ["2026-09", "2026-07", "2026-06"]);
    const { slides, counts } = await generateAndCount();
    expect(slides.slide_21_green_smiley).toBeUndefined();
    expect(counts.greenSmiley).toBe(0);
    expect(console.warn).toHaveBeenCalledExactlyOnceWith("[ppt] green smiley skipped: no scores for 2026-08");
  });

  it.each([
    { months: [], missing: "2026-09, 2026-08, 2026-07" },
    { months: ["2026-09"], missing: "2026-08, 2026-07" },
    { months: ["2026-09", "2026-08"], missing: "2026-07" },
  ])("skips $months history and warns about every absent month", async ({ months, missing }) => {
    scoreRows = history(member("short", "Short"), months);
    const { slides, counts } = await generateAndCount();
    expect(slides.slide_21_green_smiley).toBeUndefined();
    expect(counts.greenSmiley).toBe(0);
    expect(counts.fiveConsecutiveGreen).toBe(0);
    expect(console.warn).toHaveBeenCalledExactlyOnceWith(`[ppt] green smiley skipped: no scores for ${missing}`);
  });

  it("renders only active members green in all three expected months", async () => {
    const grey = history(member("grey", "Grey"), PRIOR_THREE);
    grey[1].colorStatus = "GREY";
    scoreRows = [
      ...history(member("alex", "Alex"), PRIOR_THREE, [80, 85, 90]),
      ...history(member("bella", "Bella"), PRIOR_THREE, [95, 90, 90]),
      ...history(member("inactive", "Inactive", "INACTIVE"), PRIOR_THREE, [100, 100, 100]),
      ...history(member("on-leave", "OnLeave", "ON_LEAVE"), PRIOR_THREE),
      ...history(member("personal-gap", "PersonalGap"), ["2026-09", "2026-07", "2026-06"]),
      ...history(member("future", "Future"), ["2026-11", "2026-10", "2026-09"]),
      ...history(member("other", "OtherChapter"), PRIOR_THREE, [], "other-fictional-chapter"),
      ...grey,
    ];
    const { people, counts } = await generateAndCount();
    expect(people.map((person) => person.name)).toEqual(["Bella Fixture", "Alex Fixture"]);
    expect(counts.greenSmiley).toBe(2);
    expect(counts.fiveConsecutiveGreen).toBe(0);
    expect(console.warn).not.toHaveBeenCalled();
  });

  it("requires chapter-local history even when another chapter has the missing month", async () => {
    scoreRows = [
      ...history(member("gap", "Gap"), ["2026-09", "2026-07", "2026-06"]),
      ...history(member("foreign", "Foreign"), ["2026-08"], [], "other-fictional-chapter"),
    ];
    const { slides, counts } = await generateAndCount();
    expect(slides.slide_21_green_smiley).toBeUndefined();
    expect(counts.greenSmiley).toBe(0);
    expect(console.warn).toHaveBeenCalledExactlyOnceWith("[ppt] green smiley skipped: no scores for 2026-08");
  });

  it("does not treat complete inactive history as a missing month", async () => {
    scoreRows = history(member("inactive", "Inactive", "INACTIVE"), PRIOR_THREE);
    const { slides, counts } = await generateAndCount();
    expect(slides.slide_21_green_smiley).toBeUndefined();
    expect(counts.greenSmiley).toBe(0);
    expect(console.warn).not.toHaveBeenCalled();
  });

  it("recognizes GREY-only months as available data while excluding broken streaks", async () => {
    scoreRows = history(member("grey", "Grey"), PRIOR_THREE).map((row) => ({ ...row, colorStatus: "GREY" }));
    const { slides, counts } = await generateAndCount();
    expect(slides.slide_21_green_smiley).toBeUndefined();
    expect(counts.greenSmiley).toBe(0);
    expect(console.warn).not.toHaveBeenCalled();
  });

  it("uses the same exact month windows and active filter in generator and health queries", async () => {
    scoreRows = history(member("five", "Five"), [...PRIOR_FIVE, "2026-04", "2026-10", "2026-11"]);
    const { people, counts } = await generateAndCount();
    expect(people.map((person) => person.name)).toEqual(["Five Fixture"]);
    expect(counts.greenSmiley).toBe(1);
    expect(counts.fiveConsecutiveGreen).toBe(1);
    const calls = vi.mocked(prisma.monthlyScore.findMany).mock.calls.map(([args]) => args as ScoreQuery);
    const historyQueries = calls.filter((args) => Array.isArray(args.distinct));
    expect(historyQueries.map((args) => args.where)).toEqual([
      { chapterId: CHAPTER_ID, month: { in: PRIOR_THREE } },
      { chapterId: CHAPTER_ID, month: { in: PRIOR_THREE } },
      { chapterId: CHAPTER_ID, month: { in: PRIOR_FIVE } },
    ]);
    expect(calls.filter((args) => args.where?.colorStatus === "GREEN").map((args) => args.where)).toEqual([
      { chapterId: CHAPTER_ID, month: { in: PRIOR_THREE }, colorStatus: "GREEN", member: { status: "ACTIVE" } },
      { chapterId: CHAPTER_ID, month: { in: PRIOR_THREE }, colorStatus: "GREEN", member: { status: "ACTIVE" } },
      { chapterId: CHAPTER_ID, month: { in: PRIOR_FIVE }, colorStatus: "GREEN", member: { status: "ACTIVE" } },
    ]);
  });

  it("keeps the five-month requirement when three and four months qualify for Green Smiley", async () => {
    scoreRows = [
      ...history(member("five", "Five"), PRIOR_FIVE),
      ...history(member("four", "Four"), PRIOR_FIVE.slice(0, 4)),
      ...history(member("three", "Three"), PRIOR_THREE),
      ...history(member("inactive-five", "InactiveFive", "INACTIVE"), PRIOR_FIVE),
    ];
    const { people, counts } = await generateAndCount();
    expect(people.map((person) => person.name)).toEqual(["Five Fixture", "Four Fixture", "Three Fixture"]);
    expect(counts.greenSmiley).toBe(3);
    expect(counts.fiveConsecutiveGreen).toBe(1);
  });

  it("does not backfill the five-month window with April when May is missing", async () => {
    scoreRows = history(member("five-gap", "FiveGap"), ["2026-09", "2026-08", "2026-07", "2026-06", "2026-04"]);
    const { people, counts } = await generateAndCount();
    expect(people.map((person) => person.name)).toEqual(["FiveGap Fixture"]);
    expect(counts.greenSmiley).toBe(1);
    expect(counts.fiveConsecutiveGreen).toBe(0);
    expect(console.warn).not.toHaveBeenCalled();
  });

  it("rolls both three- and five-month windows across January into the previous year", async () => {
    vi.setSystemTime(new Date("2026-01-09T06:00:00Z"));
    scoreRows = [
      ...history(member("five", "Five"), ["2025-12", "2025-11", "2025-10", "2025-09", "2025-08"]),
      ...history(member("three", "Three"), ["2025-12", "2025-11", "2025-10"]),
      ...history(member("current", "Current"), ["2026-01", "2025-12", "2025-11"]),
    ];
    const { people, counts } = await generateAndCount();
    expect(people.map((person) => person.name)).toEqual(["Five Fixture", "Three Fixture"]);
    expect(counts.latestMonth).toBe("2026-01");
    expect(counts.greenSmiley).toBe(2);
    expect(counts.fiveConsecutiveGreen).toBe(1);
  });

  it("warns about the exact December gap rather than using an older year-end score", async () => {
    vi.setSystemTime(new Date("2026-01-09T06:00:00Z"));
    scoreRows = history(member("year-gap", "YearGap"), ["2025-11", "2025-10", "2025-09"]);
    const { slides, counts } = await generateAndCount();
    expect(slides.slide_21_green_smiley).toBeUndefined();
    expect(counts.greenSmiley).toBe(0);
    expect(console.warn).toHaveBeenCalledExactlyOnceWith("[ppt] green smiley skipped: no scores for 2025-12");
  });

  it("preserves max-score, display-name and member-id ordering and atomic card fields", async () => {
    scoreRows = [
      ...history(member("z-same", "ZNative", "ACTIVE", "Same"), PRIOR_THREE),
      ...history(member("bob", "Bob"), PRIOR_THREE),
      ...history(member("alpha", "Zoe", "ACTIVE", "Alpha"), PRIOR_THREE),
      ...history(member("a-same", "ANative", "ACTIVE", "Same"), PRIOR_THREE),
      ...history(member("highest", "ZHighest"), PRIOR_THREE, [81, 100, 80]),
    ];
    const { slides, people, counts } = await generateAndCount();
    expect(people.map((person) => person.name)).toEqual([
      "ZHighest Fixture", "Zoe Fixture", "Bob Fixture", "ANative Fixture", "ZNative Fixture",
    ]);
    expect(counts.greenSmiley).toBe(5);
    expect(slides.slide_21_green_smiley.people).toEqual([
      { name: "ZHighest Fixture", role: "highest Company", company: "highest Company", category: "Fictional Category", photo: "" },
      { name: "Zoe Fixture", role: "alpha Company", company: "alpha Company", category: "Fictional Category", photo: "" },
      { name: "Bob Fixture", role: "bob Company", company: "bob Company", category: "Fictional Category", photo: "" },
      { name: "ANative Fixture", role: "a-same Company", company: "a-same Company", category: "Fictional Category", photo: "" },
      { name: "ZNative Fixture", role: "z-same Company", company: "z-same Company", category: "Fictional Category", photo: "" },
    ]);
  });

  it("updates generator and health consistently when a qualifying member becomes inactive", async () => {
    const person = member("changed", "Changed");
    scoreRows = history(person, PRIOR_THREE);
    expect((await generateAndCount()).counts.greenSmiley).toBe(1);
    person.status = "INACTIVE";
    const { slides, counts } = await generateAndCount();
    expect(slides.slide_21_green_smiley).toBeUndefined();
    expect(counts.greenSmiley).toBe(0);
  });
});
