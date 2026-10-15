import { beforeEach, describe, expect, it, vi } from "vitest";
const powerSlotDefinition = vi.hoisted(() => vi.fn());

vi.mock("@/lib/prisma", () => ({
  prisma: {
    rawActivityData: { findFirst: vi.fn(), findMany: vi.fn() },
    monthlyScore: { findMany: vi.fn() },
    slideDefinition: { findUnique: powerSlotDefinition },
    chapterAudioTrack: { findUnique: vi.fn() },
    chapterDesignation: { findMany: vi.fn() },
    roleSlideMapping: { findFirst: vi.fn() },
    member: { findMany: vi.fn() },
    chapter: { findUnique: vi.fn() },
  },
}));
vi.mock("@/lib/ppt/seating-members", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/ppt/seating-members")>()),
  loadPublishedSeatingMembers: vi.fn(),
}));
vi.mock("@/lib/ppt/resolve-category-subtitle", () => ({ resolveCategorySubtitle: vi.fn(() => "Software") }));
vi.mock("@/lib/ppt/rules/consecutive-green-members", () => ({ filterConsecutiveGreenMembers: vi.fn(() => []) }));
vi.mock("@/lib/ppt/rules/previous-calendar-month", () => ({ previousCalendarMonth: vi.fn(() => "2026-09") }));
vi.mock("@/lib/ppt/rules/top-by-metric", () => ({ topByMetric: vi.fn(() => []) }));
vi.mock("@/lib/ppt/rules/photo-ring-color", () => ({ colorStatusToHex: vi.fn(() => null), prevMonthKeyFromMeetingDate: vi.fn(() => "2026-09") }));
vi.mock("@/lib/ppt/interleave-positions.mjs", () => ({ computeInterleavedPositions: vi.fn(() => []) }));
vi.mock("@/lib/ppt/generators/birthdays.mjs", () => ({ generateBirthdaySlides: vi.fn() }));

import { prisma } from "@/lib/prisma";
import { computeInterleavedPositions } from "@/lib/ppt/interleave-positions.mjs";
import { buildRulesBasedSlides } from "../generators/rules-based";
import type { MemberForSlide, SlideData } from "../types";

const CHAPTER_A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const MEMBER_A = {
  id: "member-a",
  firstName: "Alice",
  lastName: "A",
  company: "A Co",
  category: "IT",
  status: "ACTIVE",
  profile: null,
} as unknown as MemberForSlide;

describe("weekly Referrals & Testimonials month selection", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(prisma.monthlyScore.findMany).mockResolvedValue([] as never);
    vi.mocked(prisma.slideDefinition.findUnique).mockResolvedValue(null as never);
    vi.mocked(prisma.chapterAudioTrack.findUnique).mockResolvedValue(null as never);
    vi.mocked(prisma.chapterDesignation.findMany).mockResolvedValue([] as never);
    vi.mocked(prisma.roleSlideMapping.findFirst).mockResolvedValue(null as never);
    vi.mocked(prisma.member.findMany).mockResolvedValue([] as never);
    vi.mocked(prisma.chapter.findUnique).mockResolvedValue({
      meetingDay: "WEDNESDAY", timezone: "Asia/Kolkata", slipCutoffTimeOfDay: "08:00",
    } as never);
    const findFirst = prisma.rawActivityData.findFirst as unknown as {
      mockImplementation: (fn: (args: any) => Promise<any>) => void;
    };
    findFirst.mockImplementation(async ({ where }: any) => {
      // This mirrors the recorded incident: B has a newer import, but the
      // requested A deck must select A's own current business-period row.
      return where.chapterId === CHAPTER_A
        ? ({ reportMonth: "2026-09" } as never)
        : ({ reportMonth: "2026-10" } as never);
    });
    const findMany = prisma.rawActivityData.findMany as unknown as {
      mockImplementation: (fn: (args: any) => Promise<any>) => void;
    };
    findMany.mockImplementation(async ({ where }: any) => {
      if (where.chapterId === CHAPTER_A && where.reportType === "MONTHLY" && where.reportMonth === "2026-09" && !where.member) {
        return [{ memberId: "member-a", rawRowData: { slipsDraft: { referralsGiven: 7, oneToOnes: 3, ceus: 2 } } }] as never;
      }
      return [] as never;
    });
  });

  it.each([
    { archived: true, enabled: true, expectedSlots: 0 },
    { archived: false, enabled: false, expectedSlots: 0 },
    { archived: false, enabled: true, expectedSlots: 1 },
  ])('interleaves only live enabled Power Slots ($archived, $enabled)', async ({ archived, enabled, expectedSlots }) => {
    powerSlotDefinition.mockImplementation(async ({ where }: { where: { isArchived?: boolean } }) => {
      if (where.isArchived === false && archived) return null as never;
      return { isArchived: archived, isEnabled: enabled, config: {
        power_slots: [{ order: 1, title: 'Deleted slot', media_path: '/fixture.mp4', media_type: 'video' }],
      } } as never;
    });
    vi.mocked(computeInterleavedPositions).mockReturnValue([1]);
    const slides: Record<string, SlideData> = {};
    await buildRulesBasedSlides(slides, CHAPTER_A, [MEMBER_A], { meetingDate: '2026-10-03' }, [MEMBER_A]);
    const cards = (slides.slide_46_weekly_presentation as { _cards: Array<Record<string, unknown>> })._cards;
    expect(cards.filter(card => card.__unit === 'power_slot')).toHaveLength(expectedSlots);
    expect(cards.filter(card => card.__unit !== 'power_slot')).toHaveLength(1);
  });

  it("uses the requested chapter's selected period for both the month and the rows", async () => {
    const slides: Record<string, SlideData> = {};

    await buildRulesBasedSlides(slides, CHAPTER_A, [MEMBER_A], { meetingDate: "2026-10-03" }, [MEMBER_A]);

    const card = (slides.slide_66_referrals_testimonials as { _cards: Array<Record<string, string>> })._cards[0];
    expect(card.referrals).toBe("7");
    expect(prisma.rawActivityData.findFirst).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({ chapterId: CHAPTER_A, reportType: "MONTHLY" }),
    }));
    expect(prisma.rawActivityData.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({ chapterId: CHAPTER_A, reportType: "MONTHLY", reportMonth: "2026-09" }),
    }));
  });

  it("opts ordinary Weekly and R&T cards into their reference countdowns", async () => {
    const slides: Record<string, SlideData> = {};

    await buildRulesBasedSlides(slides, CHAPTER_A, [MEMBER_A], { meetingDate: "2026-10-03" }, [MEMBER_A]);

    const weeklyCard = (slides.slide_46_weekly_presentation as {
      _cards: Array<Record<string, unknown>>;
    })._cards[0];
    const referralCard = (slides.slide_66_referrals_testimonials as {
      _cards: Array<Record<string, unknown>>;
    })._cards[0];

    expect(weeklyCard).toMatchObject({ timer: "30", show_timer: true });
    expect(referralCard).toMatchObject({ timer: "15", show_timer: true });
  });

  it("keeps interleaved Power Slot and FFF cards free of presentation timers", async () => {
    vi.mocked(prisma.slideDefinition.findUnique).mockResolvedValue({
      isEnabled: true,
      config: { power_slots: [{ order: 1, title: "Power Slot", media_path: "/tmp/power.mp4", media_type: "video/mp4" }] },
    } as never);
    vi.mocked(prisma.chapterDesignation.findMany).mockResolvedValue([{
      order: 1,
      member: MEMBER_A,
    }] as never);
    vi.mocked(computeInterleavedPositions).mockReturnValue([1]);
    const slides: Record<string, SlideData> = {};

    await buildRulesBasedSlides(slides, CHAPTER_A, [MEMBER_A], { meetingDate: "2026-10-03" }, [MEMBER_A]);

    const weeklyCards = (slides.slide_46_weekly_presentation as {
      _cards: Array<Record<string, unknown>>;
    })._cards;
    const referralCards = (slides.slide_66_referrals_testimonials as {
      _cards: Array<Record<string, unknown>>;
    })._cards;
    const weeklyMember = weeklyCards.find((card) => card.__unit !== "power_slot");
    const powerSlot = weeklyCards.find((card) => card.__unit === "power_slot");
    const referralMember = referralCards.find((card) => card.__unit !== "fff");
    const fff = referralCards.find((card) => card.__unit === "fff");

    expect(weeklyMember).toMatchObject({ timer: "30", show_timer: true });
    expect(referralMember).toMatchObject({ timer: "15", show_timer: true });
    expect(powerSlot).not.toHaveProperty("show_timer");
    expect(fff).not.toHaveProperty("show_timer");
  });

  it("passes only the approved video when a record also has approved photos (video wins)", async () => {
    const slides: Record<string, SlideData> = {};
    const mixedMember = {
      ...MEMBER_A,
      profile: {
        productServiceVideo: "/uploads/members/approved-video.mp4",
        productPhotos: ["/uploads/members/approved-photo.jpg"],
      },
    } as unknown as MemberForSlide;

    await buildRulesBasedSlides(slides, CHAPTER_A, [mixedMember], { meetingDate: "2026-10-03" }, [mixedMember]);

    const card = (slides.slide_46_weekly_presentation as { _cards: Array<Record<string, unknown>> })._cards[0];
    expect(String(card.video_path)).toMatch(/approved-video\.mp4$/);
    expect(card.productServiceVideo).toBe(card.video_path);
    expect(card.productPhotos).toEqual([]);
  });

  it("keeps designation fallback pages and records their advisory page-cap overflow", async () => {
    vi.mocked(prisma.roleSlideMapping.findFirst).mockResolvedValue({
      roleDefinition: { maxPerSlide: 6, maxSlidePages: 1 },
    } as never);
    const slides: Record<string, SlideData> = {
      slide_37_champions: {
        _template_key: "champions_auto",
        members: [{ name: "Designation A" }],
      },
      slide_37_champions__2: {
        _template_key: "champions_auto",
        members: [{ name: "Designation B" }],
      },
    };

    const warnings = await buildRulesBasedSlides(
      slides,
      CHAPTER_A,
      [],
      { meetingDate: "2026-10-03" },
      [],
    );

    expect(warnings).toEqual([{
      code: "CHAMPION_PAGE_CAP_EXCEEDED",
      slideKey: "slide_37_champions",
      configuredCap: 1,
      requiredPages: 2,
    }]);
    expect(Object.keys(slides)).toEqual(expect.arrayContaining([
      "slide_37_champions",
      "slide_37_champions__2",
    ]));
  });
});
