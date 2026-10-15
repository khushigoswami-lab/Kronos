import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  preflight: vi.fn(),
  legacyCount: vi.fn(),
  loadRules: vi.fn(),
  powerSlot: vi.fn(),
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    chapter: { findUnique: vi.fn() },
    slideDefinition: { findUnique: mocks.powerSlot, findMany: vi.fn() },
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
import { fetchSlideNumbering, computeSlideNumberingPure } from "../slide-numbering.ts";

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

  it.each([
    { archived: true, enabled: true, range: { start: 0, end: 0 }, next: 1 },
    { archived: false, enabled: false, range: { start: 0, end: 0 }, next: 1 },
    { archived: false, enabled: true, range: { start: 1, end: 1 }, next: 2 },
  ])('numbers only live enabled Power Slots ($archived, $enabled)', async ({ archived, enabled, range, next }) => {
    mocks.powerSlot.mockImplementation(async ({ where }: { where: { isArchived?: boolean } }) => {
      if (where.isArchived === false && archived) return null as never;
      return { isArchived: archived, isEnabled: enabled, config: { power_slots: [{ title: 'Slot' }] } } as never;
    });
    const result = await fetchSlideNumbering(CHAPTER_ID, [
      { slideKey: 'slide_46a_power_slots', slideType: 'STATIC', templateKey: 'power_slot', isEnabled: true },
      defs[2],
    ]);
    expect(result.slide_46a_power_slots).toEqual(range);
    expect(result.after).toEqual({ start: next, end: next });
  });

  it('does not assign a position to archived definitions supplied by an archive inventory', async () => {
    const result = await fetchSlideNumbering(CHAPTER_ID, [
      { ...defs[2], slideKey: 'deleted', isArchived: true }, defs[2],
    ]);
    expect(result.deleted).toEqual({ start: 0, end: 0 });
    expect(result.after).toEqual({ start: 1, end: 1 });
  });
  it('omits archived rows in the pure numbering entry point even when no counts were loaded', () => {
    expect(computeSlideNumberingPure([{ ...defs[2], slideKey: 'deleted', isArchived: true }, defs[2]], {})).toEqual({
      deleted: { start: 0, end: 0 }, after: { start: 1, end: 1 },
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
