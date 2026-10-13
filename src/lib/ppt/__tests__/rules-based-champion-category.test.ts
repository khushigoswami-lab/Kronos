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
vi.mock("@/lib/ppt/rules/consecutive-green-members", () => ({
  filterConsecutiveGreenMembers: vi.fn(() => []),
}));
vi.mock("@/lib/ppt/rules/previous-calendar-month", () => ({ previousCalendarMonth: vi.fn(() => "2026-09") }));
vi.mock("@/lib/ppt/rules/photo-ring-color", () => ({ colorStatusToHex: vi.fn(() => null), prevMonthKeyFromMeetingDate: vi.fn(() => "2026-09") }));
vi.mock("@/lib/ppt/interleave-positions.mjs", () => ({ computeInterleavedPositions: vi.fn(() => []) }));
vi.mock("@/lib/ppt/generators/birthdays.mjs", () => ({ generateBirthdaySlides: vi.fn() }));
vi.mock("@/lib/utils/current-period", () => ({ getCurrentPeriodMonth: vi.fn(() => "2026-10") }));

import { prisma } from "@/lib/prisma";
import { buildRulesBasedSlides } from "../generators/rules-based";
import { categoryLeaf } from "../resolve-category-subtitle";
import type { SlideData } from "../types";

const CHAPTER_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";

function member(first: string, category: string, profile: Record<string, unknown> | null) {
  return { firstName: first, lastName: "Champion", company: "", category, profile };
}

function row(memberId: string, who: ReturnType<typeof member>, metrics: Partial<Record<string, number>>) {
  return {
    memberId,
    referralsGiven: 0,
    oneToOnes: 0,
    visitorsInvited: 0,
    tyfcbValue: 0,
    ...metrics,
    member: who,
  };
}

const DOCTOR_PATH = "Health & Wellness > Doctor/Physician > Doctor/Physician";
const MACHINERY_PATH =
  "Manufacturing > Machinery & Equipment Manufacture > Machinery & Equipment Manufacture";

describe("champions category leaf", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(prisma.chapter.findUnique).mockResolvedValue({
      meetingDay: "WEDNESDAY", timezone: "Asia/Kolkata", slipCutoffTimeOfDay: "08:00",
    } as never);
    vi.mocked(prisma.member.findMany).mockResolvedValue([] as never);
    vi.mocked(prisma.roleSlideMapping.findFirst).mockResolvedValue(null as never);
    vi.mocked(prisma.monthlyScore.findMany).mockResolvedValue([] as never);
    vi.mocked(prisma.rawActivityData.findMany).mockImplementation((async (args?: unknown) => {
      const where = (args as { where?: Record<string, unknown> } | undefined)?.where;
      if (where?.reportMonth === "2026-09" && where.reportType === "MONTHLY") {
        return [
          // No profile at all: only the Member-table full path is known.
          row("doc", member("Doc", DOCTOR_PATH, null), { visitorsInvited: 5 }),
          // Profile with a BNI path and no presenting category.
          row("mach", member("Mach", "ignored", { bniCategory: MACHINERY_PATH, companyName: "Mach Co" }), { referralsGiven: 9 }),
          // Author-entered presenting category always wins.
          row("pres", member("Pres", DOCTOR_PATH, { presentingCategory: "Family Doctor", companyName: "Pres Clinic" }), { oneToOnes: 4 }),
          row("tyfcb", member("Tyfcb", "Retail > Diamonds > Diamonds", { companyName: "Gems Ltd" }), { tyfcbValue: 7 }),
        ] as never;
      }
      return [] as never;
    }) as never);
  });

  async function champions() {
    const slides: Record<string, SlideData> = {};
    await buildRulesBasedSlides(slides, CHAPTER_ID, [], { meetingDate: "2026-10-03" }, []);
    const pages = Object.entries(slides).filter(([key]) => key.startsWith("slide_37_champions"));
    return pages.map(([, page]) => page as unknown as { title: string; members: Array<Record<string, unknown>> });
  }

  it("never prints a full BNI path for any champion category", async () => {
    const pages = await champions();
    expect(pages.map((page) => page.title)).toEqual([
      "Most TYFCB - September 2026",
      "Most Referrals - September 2026",
      "Most 1-2-1s - September 2026",
      "For Adding Value To The Chapter",
    ]);
    for (const page of pages) {
      for (const winner of page.members) {
        expect(String(winner.category)).not.toContain(">");
        expect(String(winner.company)).not.toContain(">");
      }
    }
  });

  it("uses the leaf for a member with no profile (Most Visitors)", async () => {
    const pages = await champions();
    const visitors = pages.find((page) => page.title === "For Adding Value To The Chapter")!;
    expect(visitors.members).toHaveLength(1);
    expect(visitors.members[0]).toMatchObject({
      name: "Doc Champion",
      category: "Doctor/Physician",
      company: "Doctor/Physician",
    });
  });

  it("keeps presenting category and the leaf of the BNI path", async () => {
    const pages = await champions();
    const referrals = pages.find((page) => page.title.startsWith("Most Referrals"))!;
    expect(referrals.members[0]).toMatchObject({
      category: "Machinery & Equipment Manufacture",
      company: "Mach Co",
    });
    const oneToOnes = pages.find((page) => page.title.startsWith("Most 1-2-1s"))!;
    expect(oneToOnes.members[0]).toMatchObject({ category: "Family Doctor", company: "Pres Clinic" });
  });
});

describe("categoryLeaf", () => {
  it("returns the last non-empty segment of a BNI path", () => {
    expect(categoryLeaf(DOCTOR_PATH)).toBe("Doctor/Physician");
    expect(categoryLeaf(MACHINERY_PATH)).toBe("Machinery & Equipment Manufacture");
    expect(categoryLeaf("Retail > Diamonds >  ")).toBe("Diamonds");
  });

  it("leaves values without a separator, and blanks, alone", () => {
    expect(categoryLeaf("  Consulting ")).toBe("Consulting");
    expect(categoryLeaf("")).toBe("");
    expect(categoryLeaf(null)).toBe("");
    expect(categoryLeaf(undefined)).toBe("");
  });
});
