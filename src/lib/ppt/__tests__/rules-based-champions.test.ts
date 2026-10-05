// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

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

describe("B09 champion page accounting", () => {
  it("numbers each positive PALMS category page at the champions capacity", async () => {
    vi.mocked(loadRulesBasedCounts).mockResolvedValue({
      championMostReferrals: 7,
      championMost121s: 2,
      championMostVisitors: 0,
      championMostTyfcb: 0,
    } as never);

    const numbering = await fetchSlideNumbering(CHAPTER_ID, defs);

    expect(numbering.slide_37_champions).toEqual({ start: 1, end: 3 });
    expect(numbering.slide_37_champions__2).toEqual({ start: 2, end: 2 });
    expect(numbering.slide_37_champions__3).toEqual({ start: 3, end: 3 });
    expect(numbering.after).toEqual({ start: 4, end: 4 });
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

describe("HF10 champions category title formatting", () => {
  it("removes visible (Page x/y) suffix from generated Champions titles across multiple winner pages while keeping tied winners and records intact", async () => {
    const prevMonth = previousCalendarMonth();
    const champWinners = [
      {
        memberId: "champ-1",
        referralsGiven: 10,
        oneToOnes: 0,
        visitorsInvited: 0,
        tyfcbValue: 0,
        member: {
          firstName: "Alice",
          lastName: "Adams",
          company: "Alpha Design",
          category: "Architecture",
          profile: {
            memberPhotoUrl: "https://photos.test/alice.jpg",
            companyName: "Alpha Design",
            presentingCategory: "Architecture",
            bniCategory: "Architecture",
            displayFirstName: "Alice",
            displayLastName: "Adams",
          },
        },
      },
      {
        memberId: "champ-2",
        referralsGiven: 10,
        oneToOnes: 0,
        visitorsInvited: 0,
        tyfcbValue: 0,
        member: {
          firstName: "Bob",
          lastName: "Baker",
          company: "Beta Bakery",
          category: "Food",
          profile: {
            memberPhotoUrl: "https://photos.test/bob.jpg",
            companyName: "Beta Bakery",
            presentingCategory: "Food",
            bniCategory: "Food",
            displayFirstName: "Bob",
            displayLastName: "Baker",
          },
        },
      },
      {
        memberId: "champ-3",
        referralsGiven: 10,
        oneToOnes: 0,
        visitorsInvited: 0,
        tyfcbValue: 0,
        member: {
          firstName: "Charlie",
          lastName: "Clark",
          company: "Gamma Corp",
          category: "Consulting",
          profile: {
            memberPhotoUrl: null,
            companyName: "Gamma Corp",
            presentingCategory: "Consulting",
            bniCategory: "Consulting",
            displayFirstName: "Charlie",
            displayLastName: "Clark",
          },
        },
      },
    ];

    vi.mocked(prisma.rawActivityData.findMany).mockImplementation((args) => {
      return Promise.resolve(args?.where?.reportMonth === prevMonth ? champWinners : []) as unknown as ReturnType<typeof prisma.rawActivityData.findMany>;
    });

    vi.mocked(prisma.roleSlideMapping.findFirst).mockResolvedValue({
      roleDefinition: {
        maxPerSlide: 2,
        maxSlidePages: null,
      },
    } as never);

    const slides: Record<string, SlideData> = {};
    await buildRulesBasedSlides(
      slides,
      CHAPTER_ID,
      [],
      { meetingDate: "2026-10-05" },
      [],
    );

    // Spans two winner pages
    expect(slides.slide_37_champions).toBeDefined();
    expect(slides.slide_37_champions__2).toBeDefined();

    const [prevYear, prevMonthNumber] = prevMonth.split("-").map(Number);
    const monthName = [
      "January", "February", "March", "April", "May", "June",
      "July", "August", "September", "October", "November", "December",
    ][prevMonthNumber - 1];
    const expectedTitle = `Most Referrals - ${monthName} ${prevYear}`;

    // Plain category/month title without Page on each page
    expect(slides.slide_37_champions.title).toBe(expectedTitle);
    expect(slides.slide_37_champions__2.title).toBe(expectedTitle);
    expect(slides.slide_37_champions.title).not.toContain("Page");
    expect(slides.slide_37_champions__2.title).not.toContain("Page");

    // Same winner names and records on all pages
    const page1Members = (slides.slide_37_champions as { members: Array<Record<string, unknown>> }).members;
    const page2Members = (slides.slide_37_champions__2 as { members: Array<Record<string, unknown>> }).members;

    expect(page1Members).toHaveLength(2);
    expect(page2Members).toHaveLength(1);

    expect(page1Members[0]).toMatchObject({
      id: "champ-1",
      name: "Alice Adams",
      company: "Alpha Design",
      category: "Architecture",
      value: 10,
    });
    expect(page1Members[1]).toMatchObject({
      id: "champ-2",
      name: "Bob Baker",
      company: "Beta Bakery",
      category: "Food",
      value: 10,
    });
    expect(page2Members[0]).toMatchObject({
      id: "champ-3",
      name: "Charlie Clark",
      company: "Gamma Corp",
      category: "Consulting",
      value: 10,
    });

    const allMembers = [...page1Members, ...page2Members];
    expect(allMembers.map((m) => m.name)).toEqual([
      "Alice Adams",
      "Bob Baker",
      "Charlie Clark",
    ]);
    expect(allMembers.map((m) => m.value)).toEqual([10, 10, 10]);
    expect(allMembers.map((m) => m.id)).toEqual(["champ-1", "champ-2", "champ-3"]);
  });
});

