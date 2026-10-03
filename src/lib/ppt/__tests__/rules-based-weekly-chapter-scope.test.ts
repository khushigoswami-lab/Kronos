import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/prisma", () => ({
  prisma: {
    rawActivityData: { findFirst: vi.fn(), findMany: vi.fn() },
    monthlyScore: { findMany: vi.fn() },
    slideDefinition: { findUnique: vi.fn() },
    chapterAudioTrack: { findUnique: vi.fn() },
    chapterDesignation: { findMany: vi.fn() },
    member: { findMany: vi.fn() },
    chapter: { findUnique: vi.fn() },
  },
}));
vi.mock("@/lib/ppt/seating-members", () => ({ loadPublishedSeatingMembers: vi.fn() }));
vi.mock("@/lib/ppt/resolve-category-subtitle", () => ({ resolveCategorySubtitle: vi.fn(() => "Software") }));
vi.mock("@/lib/ppt/rules/consecutive-green-members", () => ({ filterConsecutiveGreenMembers: vi.fn(() => []) }));
vi.mock("@/lib/ppt/rules/previous-calendar-month", () => ({ previousCalendarMonth: vi.fn(() => "2026-09") }));
vi.mock("@/lib/ppt/rules/top-by-metric", () => ({ topByMetric: vi.fn(() => []) }));
vi.mock("@/lib/ppt/rules/photo-ring-color", () => ({ colorStatusToHex: vi.fn(() => null), prevMonthKeyFromMeetingDate: vi.fn(() => "2026-09") }));
vi.mock("@/lib/ppt/interleave-positions.mjs", () => ({ computeInterleavedPositions: vi.fn(() => []) }));
vi.mock("@/lib/ppt/generators/birthdays.mjs", () => ({ generateBirthdaySlides: vi.fn() }));

import { prisma } from "@/lib/prisma";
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
    vi.mocked(prisma.member.findMany).mockResolvedValue([] as never);
    vi.mocked(prisma.chapter.findUnique).mockResolvedValue({
      meetingDay: "WEDNESDAY", timezone: "Asia/Kolkata", slipCutoffTimeOfDay: "08:00",
    } as never);
    vi.mocked(prisma.rawActivityData.findFirst).mockImplementation((async ({ where }: any) => {
      // This mirrors the recorded incident: B has a newer import, but the
      // requested A deck must select A's own current business-period row.
      return where.chapterId === CHAPTER_A
        ? ({ reportMonth: "2026-09" } as never)
        : ({ reportMonth: "2026-10" } as never);
    }) as unknown as typeof prisma.rawActivityData.findFirst);
    vi.mocked(prisma.rawActivityData.findMany).mockImplementation((async ({ where }: any) => {
      if (where.chapterId === CHAPTER_A && where.reportType === "MONTHLY" && where.reportMonth === "2026-09" && !where.member) {
        return [{ memberId: "member-a", rawRowData: { slipsDraft: { referralsGiven: 7, oneToOnes: 3, ceus: 2 } } }] as never;
      }
      return [] as never;
    }) as typeof prisma.rawActivityData.findMany);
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

});
