// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/prisma", () => ({
  prisma: {
    rawActivityData: { findFirst: vi.fn(), findMany: vi.fn() },
    monthlyScore: { findMany: vi.fn() },
    slideDefinition: { findUnique: vi.fn() },
    chapterAudioTrack: { findUnique: vi.fn() },
    chapterDesignation: { findMany: vi.fn() },
    roleSlideMapping: { findFirst: vi.fn() },
    member: { findMany: vi.fn() },
    chapter: { findUnique: vi.fn() },
  },
}));
vi.mock("@/lib/ppt/resolve-category-subtitle", () => ({
  resolveCategorySubtitle: vi.fn(({ presentingCategory, bniCategory, memberCategory }) =>
    presentingCategory || bniCategory || memberCategory || ""
  ),
}));
vi.mock("@/lib/ppt/rules/consecutive-green-members", () => ({
  filterConsecutiveGreenMembers: vi.fn(),
}));
vi.mock("@/lib/ppt/rules/previous-calendar-month", () => ({ previousCalendarMonth: vi.fn(() => "2026-09") }));
vi.mock("@/lib/ppt/rules/top-by-metric", () => ({ topByMetric: vi.fn(() => []) }));
vi.mock("@/lib/ppt/rules/photo-ring-color", () => ({ colorStatusToHex: vi.fn(() => null), prevMonthKeyFromMeetingDate: vi.fn(() => "2026-09") }));
vi.mock("@/lib/ppt/interleave-positions.mjs", () => ({ computeInterleavedPositions: vi.fn(() => []) }));
vi.mock("@/lib/ppt/generators/birthdays.mjs", () => ({ generateBirthdaySlides: vi.fn() }));
vi.mock("@/lib/utils/current-period", () => ({ getCurrentPeriodMonth: vi.fn(() => "2026-10") }));

import { prisma } from "@/lib/prisma";
import { filterConsecutiveGreenMembers } from "@/lib/ppt/rules/consecutive-green-members";
import { buildRulesBasedSlides } from "../generators/rules-based";
import type { SlideData } from "../types";

const CHAPTER_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const clubMember = {
  firstName: "Club",
  lastName: "Member",
  company: "Legacy Club Co",
  category: "Legacy Club Category",
  profile: {
    companyName: "Club Company",
    presentingCategory: "Club Category",
    bniCategory: null,
    memberPhotoUrl: "/uploads/members/club-member.jpg",
  },
};
const greenMember = {
  firstName: "Green",
  lastName: "Member",
  company: "Legacy Green Co",
  category: "Legacy Green Category",
  profile: {
    companyName: "Green Company",
    presentingCategory: "Green Category",
    bniCategory: null,
    memberPhotoUrl: "/uploads/members/green-member.jpg",
  },
};

function greenMemberNamed(firstName: string, lastName: string, displayFirstName?: string) {
  return {
    ...greenMember,
    firstName,
    lastName,
    profile: {
      ...greenMember.profile,
      displayFirstName: displayFirstName ?? null,
      displayLastName: null,
    },
  };
}

describe("rules-based atomic member payloads", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(prisma.chapter.findUnique).mockResolvedValue({
      meetingDay: "WEDNESDAY", timezone: "Asia/Kolkata", slipCutoffTimeOfDay: "08:00",
    } as never);
    vi.mocked(prisma.member.findMany).mockResolvedValue([] as never);
    vi.mocked(prisma.roleSlideMapping.findFirst).mockResolvedValue(null as never);
    vi.mocked(prisma.monthlyScore.findMany).mockImplementation((async (args?: unknown) => {
      const distinct = (args as { distinct?: unknown } | undefined)?.distinct;
      return Array.isArray(distinct)
        ? [{ month: "2026-09" }, { month: "2026-08" }, { month: "2026-07" }] as never
        : [] as never;
    }) as never);
    vi.mocked(filterConsecutiveGreenMembers).mockReturnValue([
      { memberId: "green-member", totalScore: 100, member: greenMember },
    ] as never);
    vi.mocked(prisma.rawActivityData.findMany).mockImplementation((async (args?: unknown) => {
      const where = (args as { where?: Record<string, unknown> } | undefined)?.where;
      if (where?.reportMonth === "2026-10" && where.reportType === "MONTHLY") {
        return [{
          memberId: "club-member",
          rawRowData: { lifetimeSponsorships: 4 },
          member: clubMember,
        }] as never;
      }
      return [] as never;
    }) as never);
  });

  it("keeps category and company with each Club and Green Smiley member card", async () => {
    const slides: Record<string, SlideData> = {};

    await buildRulesBasedSlides(slides, CHAPTER_ID, [], { meetingDate: "2026-10-03" }, []);

    expect(slides.slide_18_silver_club).toMatchObject({
      people: [{
        name: "Club Member",
        role: "Club Company",
        company: "Club Company",
        category: "Club Category",
        photo: expect.stringMatching(/club-member\.jpg$/),
      }],
    });
    expect(slides.slide_21_green_smiley).toMatchObject({
      people: [{
        name: "Green Member",
        role: "Green Company",
        company: "Green Company",
        category: "Green Category",
        photo: expect.stringMatching(/green-member\.jpg$/),
      }],
    });
  });

  it("orders equal-score Green Smiley members by display name", async () => {
    vi.mocked(filterConsecutiveGreenMembers).mockReturnValue([
      { memberId: "zara", maxScore: 100, member: greenMemberNamed("Zara", "Zed") },
      { memberId: "alice", maxScore: 100, member: greenMemberNamed("Alice", "Able", "Alicia") },
      { memberId: "bob", maxScore: 100, member: greenMemberNamed("Bob", "Baker") },
    ] as never);
    const slides: Record<string, SlideData> = {};

    await buildRulesBasedSlides(slides, CHAPTER_ID, [], { meetingDate: "2026-10-03" }, []);

    expect((slides.slide_21_green_smiley as { people: Array<{ name: string }> }).people.map((person) => person.name))
      .toEqual(["Alice Able", "Bob Baker", "Zara Zed"]);
  });
});
