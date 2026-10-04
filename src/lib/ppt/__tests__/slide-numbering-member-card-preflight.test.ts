import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  preflight: vi.fn(),
  legacyCount: vi.fn(),
  loadRules: vi.fn(),
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    chapter: { findUnique: vi.fn() },
    slideDefinition: { findUnique: vi.fn(), findMany: vi.fn() },
    roleSlideMapping: { findMany: vi.fn() },
    chapterDesignation: { findMany: vi.fn() },
  },
}));
vi.mock("../rules-based-counts", () => ({ loadRulesBasedCounts: mocks.loadRules }));
vi.mock("../seating-members", () => ({
  loadMemberCardRosterPreflight: mocks.preflight,
  loadSeatingMemberCount: mocks.legacyCount,
}));
vi.mock("../slide-asset-check.mjs", () => ({
  slideHasMissingRequiredAsset: vi.fn(() => false),
}));

import { prisma } from "@/lib/prisma";
import { fetchSlideNumbering } from "../slide-numbering.ts";

const CHAPTER_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const defs = [
  { slideKey: "slide_46_weekly_presentation", slideType: "RULES_BASED", templateKey: "weekly_presentation", isEnabled: true },
  { slideKey: "slide_66_referrals_testimonials", slideType: "RULES_BASED", templateKey: "referrals_testimonials", isEnabled: true },
  { slideKey: "after", slideType: "STATIC", templateKey: "title_only", isEnabled: true },
];

describe("member-card slide numbering preflight", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(prisma.chapter.findUnique).mockResolvedValue({ settings: {} } as never);
    vi.mocked(prisma.slideDefinition.findUnique).mockResolvedValue(null as never);
    vi.mocked(prisma.slideDefinition.findMany).mockResolvedValue([] as never);
    vi.mocked(prisma.roleSlideMapping.findMany).mockResolvedValue([] as never);
    vi.mocked(prisma.chapterDesignation.findMany).mockResolvedValue([] as never);
    mocks.loadRules.mockResolvedValue({});
    // This is the stale algorithm: one seated person + one unseated active
    // person. The new path must not use this approximation.
    mocks.legacyCount.mockResolvedValue(2);
    mocks.preflight.mockResolvedValue({
      plannedCount: 1,
      memberIds: ["member-seated"],
      source: "SEATING",
      zeroReason: null,
      members: [],
    });
  });

  it("uses the generation roster preflight for both member-card sections", async () => {
    const numbering = await fetchSlideNumbering(CHAPTER_ID, defs);

    expect(numbering.slide_46_weekly_presentation).toEqual({ start: 1, end: 1 });
    expect(numbering.slide_66_referrals_testimonials).toEqual({ start: 2, end: 2 });
    expect(numbering.after).toEqual({ start: 3, end: 3 });
    expect(mocks.preflight).toHaveBeenCalledWith(CHAPTER_ID, {});
    expect(mocks.legacyCount).not.toHaveBeenCalled();
  });

  it("forwards a PPT Builder manual selection to the shared roster preflight", async () => {
    mocks.preflight.mockResolvedValue({
      plannedCount: 2,
      memberIds: ["member-selected", "member-unseated"],
      source: "MANUAL_SELECTION",
      zeroReason: null,
      members: [],
    });

    const numbering = await fetchSlideNumbering(CHAPTER_ID, defs, {
      weeklyMembers: ["Selected Member"],
    });

    expect(numbering.slide_46_weekly_presentation).toEqual({ start: 1, end: 2 });
    expect(numbering.slide_66_referrals_testimonials).toEqual({ start: 3, end: 4 });
    expect(mocks.preflight).toHaveBeenCalledWith(CHAPTER_ID, {
      weeklyMembers: ["Selected Member"],
    });
  });
});
