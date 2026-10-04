// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/prisma", () => ({
  prisma: {
    chapter: { findUnique: vi.fn() },
    slideDefinition: { findUnique: vi.fn(), findMany: vi.fn() },
    roleSlideMapping: { findMany: vi.fn() },
    chapterDesignation: { findMany: vi.fn() },
  },
}));
vi.mock("../rules-based-counts", () => ({ loadRulesBasedCounts: vi.fn() }));
vi.mock("../seating-members", () => ({ loadMemberCardRosterPreflight: vi.fn() }));
vi.mock("../slide-asset-check.mjs", () => ({
  slideHasMissingRequiredAsset: vi.fn().mockReturnValue(false),
}));

import { prisma } from "@/lib/prisma";
import { loadRulesBasedCounts } from "../rules-based-counts";
import { loadMemberCardRosterPreflight } from "../seating-members";
import { fetchSlideNumbering } from "../slide-numbering.ts";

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
  vi.mocked(prisma.chapter.findUnique).mockResolvedValue({ settings: {} } as never);
  vi.mocked(prisma.slideDefinition.findUnique).mockResolvedValue(null as never);
  vi.mocked(prisma.slideDefinition.findMany).mockResolvedValue([] as never);
  vi.mocked(prisma.roleSlideMapping.findMany).mockResolvedValue([
    CHAMPION_MAPPING,
  ] as never);
  vi.mocked(prisma.chapterDesignation.findMany).mockResolvedValue([] as never);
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
