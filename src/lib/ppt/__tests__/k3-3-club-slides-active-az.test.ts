// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { join } from "node:path";
import { prisma } from "@/lib/prisma";
import { buildRulesBasedSlides } from "../generators/rules-based";
import type { MemberForSlide, SlideData } from "../types";

vi.mock("@/lib/prisma", () => ({
  prisma: {
    chapter: { findUnique: vi.fn() },
    member: { findMany: vi.fn() },
    rawActivityData: { findMany: vi.fn() },
    monthlyScore: { findMany: vi.fn() },
    roleSlideMapping: { findFirst: vi.fn() },
    chapterDesignation: { findMany: vi.fn() },
  },
}));
vi.mock("../generators/birthdays.mjs", () => ({ generateBirthdaySlides: vi.fn() }));

const CHAPTER_ID = "k3-3-test-chapter";

const CLUB_SLIDE_KEYS = [
  "slide_18_silver_club",
  "slide_18b_gold_club",
  "slide_19_vilfredo_club",
  "slide_20_double_diamond_club",
  "slide_20a_triple_diamond_club",
  "slide_20b_four_diamonds_club",
] as const;

const ALL_RECOGNITION_KEYS = [
  ...CLUB_SLIDE_KEYS,
  "slide_21_green_smiley",
] as const;

function makeMember(id: string, firstName: string, lastName: string, status = "ACTIVE", overrides: Partial<MemberForSlide> = {}) {
  return {
    id,
    firstName,
    lastName,
    status,
    company: "Test Co " + id,
    category: "Test Cat " + id,
    profile: {
      companyName: "Profile Co " + id,
      presentingCategory: "Profile Cat " + id,
      bniCategory: null,
      memberPhotoUrl: `/uploads/${id}.jpg`,
      photoCropX: 10,
      photoCropY: 20,
      photoCropZoom: 1.5,
      displayFirstName: null,
      displayLastName: null,
    },
    ...overrides,
  };
}

describe("K3.3: Club slides: active members only, names only, A→Z", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-10-14T12:00:00Z"));
    vi.mocked(prisma.chapter.findUnique).mockResolvedValue({
      meetingDay: "WEDNESDAY",
      timezone: "Asia/Kolkata",
      slipCutoffTimeOfDay: "21:30",
    } as never);
    vi.mocked(prisma.member.findMany).mockResolvedValue([]);
    vi.mocked(prisma.roleSlideMapping.findFirst).mockResolvedValue(null);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("SC1: departed and inactive members never appear on any club or green smiley slides", async () => {
    const activeMemberA = makeMember("mem-a", "Aaron", "Active", "ACTIVE");
    const inactiveMemberB = makeMember("mem-b", "Bob", "Departed", "INACTIVE");
    const departedMemberC = makeMember("mem-c", "Charlie", "Departed", "DEPARTED");

    // Mock RawActivityData returning active + inactive
    vi.mocked(prisma.rawActivityData.findMany).mockImplementation(((async (args: any) => {
      if (args?.where?.reportMonth === "2026-10" && args?.where?.reportType === "MONTHLY") {
        return [
          { memberId: activeMemberA.id, rawRowData: { lifetimeSponsorships: 5 }, member: activeMemberA },
          { memberId: inactiveMemberB.id, rawRowData: { lifetimeSponsorships: 5 }, member: inactiveMemberB },
          { memberId: departedMemberC.id, rawRowData: { lifetimeSponsorships: 5 }, member: departedMemberC },
        ] as never;
      }
      return [] as never;
    }) as never));

    // Mock MonthlyScore returning active + departed
    vi.mocked(prisma.monthlyScore.findMany).mockImplementation(((async (args: any) => {
      if (args?.distinct) return [{ month: "2026-09" }, { month: "2026-08" }, { month: "2026-07" }] as never;
      return [
        { memberId: activeMemberA.id, totalScore: 100, month: "2026-09", member: activeMemberA },
        { memberId: activeMemberA.id, totalScore: 100, month: "2026-08", member: activeMemberA },
        { memberId: activeMemberA.id, totalScore: 100, month: "2026-07", member: activeMemberA },
        { memberId: inactiveMemberB.id, totalScore: 100, month: "2026-09", member: inactiveMemberB },
        { memberId: inactiveMemberB.id, totalScore: 100, month: "2026-08", member: inactiveMemberB },
        { memberId: inactiveMemberB.id, totalScore: 100, month: "2026-07", member: inactiveMemberB },
      ] as never;
    }) as never));

    const slides: Record<string, SlideData> = {};
    await buildRulesBasedSlides(slides, CHAPTER_ID, [], { meetingDate: "2026-10-14" }, []);

    // Silver Club
    const silverPeople = (slides.slide_18_silver_club?.people ?? []) as Array<Record<string, unknown>>;
    expect(silverPeople.map((p) => p.name)).toEqual(["Aaron Active"]);

    // Green Smiley
    const greenPeople = (slides.slide_21_green_smiley?.people ?? []) as Array<Record<string, unknown>>;
    expect(greenPeople.map((p) => p.name)).toEqual(["Aaron Active"]);
  });

  it("SC2: each club slide is sorted A→Z by the displayed name", async () => {
    const memZ = makeMember("z", "Zack", "Zulu", "ACTIVE");
    const memD = makeMember("d", "Dr. Kathan", "Desai", "ACTIVE");
    const memA = makeMember("a", "Alice", "Adams", "ACTIVE", {
      profile: {
        companyName: "Profile Co",
        presentingCategory: "Profile Cat",
        bniCategory: null,
        memberPhotoUrl: "/uploads/a.jpg",
        photoCropX: null,
        photoCropY: null,
        photoCropZoom: null,
        displayFirstName: "Alicia",
        displayLastName: "Adams",
      },
    });

    vi.mocked(prisma.rawActivityData.findMany).mockImplementation(((async (args: any) => {
      if (args?.where?.reportMonth === "2026-10" && args?.where?.reportType === "MONTHLY") {
        return [
          { memberId: memZ.id, rawRowData: { lifetimeSponsorships: 10 }, member: memZ },
          { memberId: memD.id, rawRowData: { lifetimeSponsorships: 10 }, member: memD },
          { memberId: memA.id, rawRowData: { lifetimeSponsorships: 10 }, member: memA },
        ] as never;
      }
      return [] as never;
    }) as never));

    vi.mocked(prisma.monthlyScore.findMany).mockResolvedValue([] as never);

    const slides: Record<string, SlideData> = {};
    await buildRulesBasedSlides(slides, CHAPTER_ID, [], { meetingDate: "2026-10-14" }, []);

    // Vilfredo Club (8-11 sponsors)
    const vilfredoPeople = (slides.slide_19_vilfredo_club?.people ?? []) as Array<Record<string, unknown>>;
    expect(vilfredoPeople.map((p) => p.name)).toEqual([
      "Alicia Adams",
      "Dr. Kathan Desai",
      "Zack Zulu",
    ]);
  });

  it("SC3: photos plus names only, no company line, roleDisplayMode MEMBER_NAME and memberFields all false", async () => {
    const mem = makeMember("m1", "John", "Doe", "ACTIVE");

    vi.mocked(prisma.rawActivityData.findMany).mockImplementation(((async (args: any) => {
      if (args?.where?.reportMonth === "2026-10" && args?.where?.reportType === "MONTHLY") {
        return [
          { memberId: mem.id, rawRowData: { lifetimeSponsorships: 25 }, member: mem },
        ] as never;
      }
      return [] as never;
    }) as never));

    vi.mocked(prisma.monthlyScore.findMany).mockResolvedValue([] as never);

    const slides: Record<string, SlideData> = {};
    await buildRulesBasedSlides(slides, CHAPTER_ID, [], { meetingDate: "2026-10-14" }, []);

    // Four Diamonds Club (24+ sponsors)
    const fourDiamonds = slides.slide_20b_four_diamonds_club;
    expect(fourDiamonds).toBeDefined();
    expect(fourDiamonds.roleDisplayMode).toBe("MEMBER_NAME");
    expect(fourDiamonds.memberFields).toEqual({ role: false, category: false, company: false });
    expect(fourDiamonds.memberCardFacts).toEqual([{ assignment: "", category: "", company: "" }]);

    const people = fourDiamonds.people as Array<Record<string, unknown>>;
    expect(people).toHaveLength(1);
    expect(people[0].name).toBe("John Doe");
    expect(people[0].photo).toBe(join(process.cwd(), "uploads", "m1.jpg"));
    expect((people[0] as any).company).toBeUndefined();
    expect((people[0] as any).role).toBeUndefined();
    expect((people[0] as any).category).toBeUndefined();
    expect((people[0] as any).subtitle).toBeUndefined();
    expect(people[0].photo_crop_x).toBe(10);
    expect(people[0].photo_crop_y).toBe(20);
    expect(people[0].photo_crop_zoom).toBe(1.5);
  });
});
