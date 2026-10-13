// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { applyGeneratedSlideDefinitionConfig } from "../build-chapter-generated-slides";
import { buildDesignationSlidesCore } from "../generators/designation-core.mjs";
import { buildSlideData, type DisplayMode, type MemberForSlide } from "../types";

vi.mock("@/lib/prisma", () => ({
  prisma: {
    chapter: { findUnique: vi.fn() },
    slideDefinition: { findUnique: vi.fn(), findMany: vi.fn() },
    roleSlideMapping: { findMany: vi.fn(), findFirst: vi.fn() },
    chapterDesignation: { findMany: vi.fn() },
    rawActivityData: { findFirst: vi.fn(), findMany: vi.fn() },
    monthlyScore: { findMany: vi.fn() },
    chapterAudioTrack: { findUnique: vi.fn() },
    member: { findMany: vi.fn() },
  },
}));
vi.mock("../rules-based-counts", () => ({ loadRulesBasedCounts: vi.fn() }));
vi.mock("../seating-members", () => ({
  loadMemberCardRosterPreflight: vi.fn(),
  loadPublishedSeatingMembers: vi.fn().mockResolvedValue([]),
  resolveMemberCardRoster: vi.fn().mockReturnValue({ members: [] }),
}));
vi.mock("../slide-asset-check.mjs", () => ({
  slideHasMissingRequiredAsset: vi.fn().mockReturnValue(false),
}));

import { prisma } from "@/lib/prisma";
import { loadRulesBasedCounts } from "../rules-based-counts";
import { loadMemberCardRosterPreflight } from "../seating-members";
import { fetchSlideNumbering } from "../slide-numbering.ts";
import { buildRulesBasedSlides } from "../generators/rules-based";
import { previousCalendarMonth } from "../rules/previous-calendar-month";
import type { SlideData } from "../types";

const CHAPTER_ID = "chapter-1";
const CHAMPION_MAPPING = {
  slideId: "slide_37_champions",
  templateKey: "champions_auto",
  roleDefinitionId: "champions-role",
  roleDefinition: {
    maxPerSlide: 6,
    maxSlidePages: null,
    _count: { designations: 7 },
  },
};
const defs = [
  {
    slideKey: "slide_37_champions",
    slideType: "DESIGNATION",
    templateKey: "",
    isEnabled: true,
  },
  {
    slideKey: "after",
    slideType: "STATIC",
    templateKey: "title_only",
    isEnabled: true,
  },
];

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(prisma.chapter.findUnique).mockResolvedValue({
    settings: {},
    meetingDay: "WEDNESDAY",
    timezone: "Asia/Kolkata",
    slipCutoffTimeOfDay: "08:00",
  } as never);
  vi.mocked(prisma.slideDefinition.findUnique).mockResolvedValue(null as never);
  vi.mocked(prisma.slideDefinition.findMany).mockResolvedValue([] as never);
  vi.mocked(prisma.roleSlideMapping.findMany).mockResolvedValue([
    CHAMPION_MAPPING,
  ] as never);
  vi.mocked(prisma.roleSlideMapping.findFirst).mockResolvedValue(null as never);
  vi.mocked(prisma.chapterDesignation.findMany).mockResolvedValue([] as never);
  vi.mocked(prisma.rawActivityData.findMany).mockResolvedValue([] as never);
  vi.mocked(prisma.monthlyScore.findMany).mockResolvedValue([] as never);
  vi.mocked(prisma.chapterAudioTrack.findUnique).mockResolvedValue(null as never);
  vi.mocked(prisma.member.findMany).mockResolvedValue([] as never);
  vi.mocked(loadMemberCardRosterPreflight).mockResolvedValue({
    members: [],
    memberIds: [],
    plannedCount: 0,
    source: "ACTIVE_MEMBERS",
    zeroReason: "No active members or seated members are available for Weekly Presentation and Referrals & Testimonials.",
  });
});
afterEach(() => vi.useRealTimers());

describe("B09 champion page accounting", () => {
  it("numbers each positive PALMS category page at eight per slide, whatever the role size says", async () => {
    // CHAMPION_MAPPING has maxPerSlide 6; rule-based champions ignore it.
    vi.mocked(loadRulesBasedCounts).mockResolvedValue({
      championMostReferrals: 7,
      championMost121s: 2,
      championMostVisitors: 9,
      championMostTyfcb: 0,
    } as never);

    const numbering = await fetchSlideNumbering(CHAPTER_ID, defs);

    // Referrals 1 page, 1-2-1s 1 page, Visitors 8 + 1 = 2 pages.
    expect(numbering.slide_37_champions).toEqual({ start: 1, end: 4 });
    expect(numbering.slide_37_champions__4).toEqual({ start: 4, end: 4 });
    expect(numbering.slide_37_champions__5).toBeUndefined();
    expect(numbering.after).toEqual({ start: 5, end: 5 });
  });

  it("uses every designation fallback page only when PALMS has no positive winner", async () => {
    vi.mocked(loadRulesBasedCounts).mockResolvedValue({
      championMostReferrals: 0,
      championMost121s: 0,
      championMostVisitors: 0,
      championMostTyfcb: 0,
    } as never);

    const numbering = await fetchSlideNumbering(CHAPTER_ID, defs);

    expect(numbering.slide_37_champions).toEqual({ start: 1, end: 2 });
    expect(numbering.slide_37_champions__2).toEqual({ start: 2, end: 2 });
    expect(numbering.after).toEqual({ start: 3, end: 3 });
  });
});

function champRow(id: number, over: Record<string, unknown> = {}) {
  const first = `First${String(id).padStart(2, "0")}`;
  return {
    memberId: `champ-${id}`,
    referralsGiven: 10,
    oneToOnes: 0,
    visitorsInvited: 0,
    tyfcbValue: 0,
    member: {
      firstName: first,
      lastName: "Winner",
      company: `Company ${id}`,
      category: `Category ${id}`,
      profile: {
        memberPhotoUrl: id % 3 === 0 ? null : `https://photos.test/${id}.jpg`,
        companyName: `Company ${id}`,
        presentingCategory: `Category ${id}`,
        bniCategory: `Category ${id}`,
        displayFirstName: first,
        displayLastName: "Winner",
      },
    },
    ...over,
  };
}

async function buildChampionSlides(
  rows: ReturnType<typeof champRow>[],
  role: { maxPerSlide: number; maxSlidePages: number | null } = { maxPerSlide: 2, maxSlidePages: 1 },
) {
  const prevMonth = previousCalendarMonth();
  vi.mocked(prisma.rawActivityData.findMany).mockImplementation((args) => {
    return Promise.resolve(args?.where?.reportMonth === prevMonth ? rows : []) as unknown as ReturnType<typeof prisma.rawActivityData.findMany>;
  });
  vi.mocked(prisma.roleSlideMapping.findFirst).mockResolvedValue({ roleDefinition: role } as never);
  const slides: Record<string, SlideData> = {};
  const warnings = await buildRulesBasedSlides(slides, CHAPTER_ID, [], { meetingDate: "2026-10-05" }, []);
  return { slides, warnings, prevMonth };
}

const championKeys = (slides: Record<string, SlideData>) =>
  Object.keys(slides).filter((key) => /^slide_37_champions(__\d+)?$/.test(key));
const pageMembers = (slides: Record<string, SlideData>, key: string) =>
  (slides[key] as unknown as { members: Array<Record<string, unknown>> }).members;

describe("R5 rule-based champions", () => {
  it("preserves real PALMS category/month titles on base and overflow pages through saved config", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-10-12T12:00:00Z"));
    const { slides } = await buildChampionSlides(Array.from({ length: 9 }, (_, index) => champRow(index + 1,
      { tyfcbValue: 50, referralsGiven: 4, oneToOnes: 3, visitorsInvited: 2 })));
    applyGeneratedSlideDefinitionConfig(slides, [{ slideKey: "slide_37_champions", config: {
      title: "Champions of the Month", accent: "#123456",
    } }]);
    applyGeneratedSlideDefinitionConfig(slides, [{ slideKey: "slide_37_champions__8", config: {
      title: "Saved Overflow Title", _champion_source: "DESIGNATION",
    } }]);
    expect(championKeys(slides).map(key => slides[key].title)).toEqual([
      "Most TYFCB - September 2026", "Most TYFCB - September 2026",
      "Most Referrals - September 2026", "Most Referrals - September 2026",
      "Most 1-2-1s - September 2026", "Most 1-2-1s - September 2026",
      "For Adding Value To The Chapter", "For Adding Value To The Chapter",
    ]);
    expect(championKeys(slides).map(key => slides[key].accent)).toEqual(Array(8).fill("#123456"));
    if (process.env.LANE_D_CAPTURE) {
      const directory = path.join(process.cwd(), "artifacts/ppt-tuesday-20261013/evidence/04B/repair");
      mkdirSync(directory, { recursive: true });
      writeFileSync(path.join(directory, "champion-after-config.json"), JSON.stringify(slides, null, 2));
    }
  });

  it("retains the saved-title contract for real assignment fallback pages", async () => {
    const slides: Record<string, SlideData> = {};
    buildDesignationSlidesCore(slides, [{ role: { name: "Assignment Title", maxPerSlide: 1,
      slideMappings: [{ slideId: "slide_37_champions", templateKey: "champions_auto" }] },
      members: [champRow(1).member, champRow(2).member] }], {
      buildSlideData: (template: string, members: MemberForSlide[], role: string, mode: string, fields?: unknown) =>
        buildSlideData(template, members, role, mode as DisplayMode, fields),
      resolveUploadPath: (url: string | null | undefined) => url ?? "",
      lookupCatalogTemplateKey: () => "champions_auto",
    });
    await buildRulesBasedSlides(slides, CHAPTER_ID, [], { meetingDate: "2026-10-14" }, []);
    applyGeneratedSlideDefinitionConfig(slides, [{ slideKey: "slide_37_champions", config: { title: "Saved Assignment Title" } }]);
    expect(championKeys(slides).map(key => slides[key].title)).toEqual(["Saved Assignment Title", "Saved Assignment Title"]);
  });

  it("keeps designation-role fallback pages and their cap warning when PALMS has no positive metric", async () => {
    vi.mocked(prisma.roleSlideMapping.findFirst).mockResolvedValue({ roleDefinition: { maxPerSlide: 2, maxSlidePages: 1 } } as never);
    const fallback = {
      slide_37_champions: { _template_key: "champions_auto", members: [{ name: "alpha Test", photo: "/uploads/test.png", role: "Test Role" }] },
      slide_37_champions__2: { _template_key: "champions_auto", members: [{ name: "Dr. Test", photo: "", company: "" }] },
    };
    const before = structuredClone(fallback);
    const warnings = await buildRulesBasedSlides(fallback, CHAPTER_ID, [], { meetingDate: "2026-10-14" }, []);
    expect(fallback).toEqual(before);
    expect(warnings).toEqual([{ code: "CHAMPION_PAGE_CAP_EXCEEDED", slideKey: "slide_37_champions", configuredCap: 1, requiredPages: 2 }]);
  });

  it("emits the four PALMS categories in the binding order with the monthless visitors title", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-10-12T12:00:00Z"));
    const { slides } = await buildChampionSlides([champRow(1, { tyfcbValue: 50, referralsGiven: 4, oneToOnes: 3, visitorsInvited: 2 })]);
    expect(championKeys(slides).map(key => slides[key].title)).toEqual([
      "Most TYFCB - September 2026", "Most Referrals - September 2026", "Most 1-2-1s - September 2026", "For Adding Value To The Chapter",
    ]);
    if (process.env.LANE_D_CAPTURE) {
      const directory = path.join(process.cwd(), "artifacts/ppt-tuesday-20261013/evidence/04B/repair");
      mkdirSync(directory, { recursive: true });
      writeFileSync(path.join(directory, "champion-payloads.json"), `${JSON.stringify(Object.fromEntries(
        championKeys(slides).map(key => [key, slides[key]]),
      ), null, 2)}\n`);
    }
  });
  it("distributes a nine-way tie evenly as 5 + 4, ignoring the role's per-slide size and max pages (no cap warning)", async () => {
    const rows = Array.from({ length: 9 }, (_, i) => champRow(i + 1));
    // The role says 2 per slide and at most 1 page: neither applies to PALMS champions.
    const { slides, warnings, prevMonth } = await buildChampionSlides(rows);

    expect(championKeys(slides)).toEqual(["slide_37_champions", "slide_37_champions__2"]);
    expect(pageMembers(slides, "slide_37_champions")).toHaveLength(5);
    expect(pageMembers(slides, "slide_37_champions__2")).toHaveLength(4);
    expect(warnings.filter((warning) => warning.code === "CHAMPION_PAGE_CAP_EXCEEDED")).toEqual([]);

    const [year, month] = prevMonth.split("-").map(Number);
    const monthName = [
      "January", "February", "March", "April", "May", "June",
      "July", "August", "September", "October", "November", "December",
    ][month - 1];
    for (const key of championKeys(slides)) {
      expect(slides[key]).toMatchObject({ _template_key: "champions_auto", title: `Most Referrals - ${monthName} ${year}` });
      expect(slides[key].title).not.toContain("Page");
    }
    // Every tied winner is kept, in name order, once.
    const all = [...pageMembers(slides, "slide_37_champions"), ...pageMembers(slides, "slide_37_champions__2")];
    expect(all.map((m) => m.id)).toEqual(rows.map((r) => r.memberId));
    expect(all.map((m) => m.value)).toEqual(Array(9).fill(10));
    expect(all[0]).toMatchObject({ name: "First01 Winner", company: "Company 1", category: "Category 1", value: 10 });
  });

  it("winner rule: only the top score wins (ties included), zero scores never win, each category pages on its own", async () => {
    const rows = [
      champRow(1, { referralsGiven: 12, oneToOnes: 5, visitorsInvited: 0, tyfcbValue: "300.5" }),
      champRow(2, { referralsGiven: 12, oneToOnes: 4, visitorsInvited: 0, tyfcbValue: "300.5" }),
      champRow(3, { referralsGiven: 11, oneToOnes: 5, visitorsInvited: 0, tyfcbValue: "10" }),
    ];
    const { slides } = await buildChampionSlides(rows);
    const byCategory = Object.fromEntries(
      championKeys(slides).map((key) => [String(slides[key].title).split(" - ")[0], pageMembers(slides, key).map((m) => m.id)]),
    );
    expect(byCategory).toEqual({
      "Most Referrals": ["champ-1", "champ-2"],
      "Most 1-2-1s": ["champ-1", "champ-3"],
      "Most TYFCB": ["champ-1", "champ-2"],
    });
    // Nobody invited a visitor, so that category is skipped rather than shown empty.
    expect(Object.keys(byCategory)).not.toContain("Most Visitors");
  });

  it("winner rule: reads the previous calendar month's MONTHLY rows of ACTIVE members only", async () => {
    await buildChampionSlides([champRow(1)]);
    const queries = vi
      .mocked(prisma.rawActivityData.findMany)
      .mock.calls.map(([args]) => (args as { where?: Record<string, unknown> }).where)
      .filter((where) => (where?.member as { status?: string } | undefined)?.status === "ACTIVE" && where?.reportMonth === previousCalendarMonth());
    expect(queries.length).toBeGreaterThan(0);
    for (const where of queries) {
      expect(where).toMatchObject({
        chapterId: CHAPTER_ID,
        reportType: "MONTHLY",
        reportMonth: previousCalendarMonth(),
        member: { status: "ACTIVE" },
      });
    }
  });

  it("creates no rule-based champion slide when every PALMS category is zero", async () => {
    const { slides } = await buildChampionSlides([champRow(1, { referralsGiven: 0 })]);
    expect(championKeys(slides)).toEqual([]);
  });
});

