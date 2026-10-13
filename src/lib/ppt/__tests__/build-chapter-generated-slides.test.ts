import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  findMembers: vi.fn(),
  buildDesignationSlides: vi.fn(),
  buildRulesBasedSlides: vi.fn(),
  buildDataDrivenSlides: vi.fn(),
  loadPublishedSeatingMembers: vi.fn(),
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    member: { findMany: mocks.findMembers },
    monthlyScore: { findMany: vi.fn().mockResolvedValue([]) },
    chapterAudioTrack: { findUnique: vi.fn().mockResolvedValue(null) },
    slideDefinition: { findUnique: vi.fn().mockResolvedValue(null) },
    rawActivityData: {
      findFirst: vi.fn().mockResolvedValue(null),
      findMany: vi.fn().mockResolvedValue([]),
    },
    chapterDesignation: { findMany: vi.fn().mockResolvedValue([]) },
    // Weekly and R&T cards are emitted before the unrelated period-based slides.
    chapter: { findUnique: vi.fn().mockResolvedValue(null) },
  },
}));
vi.mock("@/lib/ppt", () => ({
  buildDesignationSlides: mocks.buildDesignationSlides,
  buildRulesBasedSlides: mocks.buildRulesBasedSlides,
  buildDataDrivenSlides: mocks.buildDataDrivenSlides,
}));
vi.mock("@/lib/ppt/seating-members", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/ppt/seating-members")>()),
  loadPublishedSeatingMembers: mocks.loadPublishedSeatingMembers,
}));

import { buildChapterGeneratedSlides } from "../build-chapter-generated-slides";
import { buildRulesBasedSlides as buildRealRulesBasedSlides } from "../generators/rules-based";

describe("buildChapterGeneratedSlides", () => {
  const chapterId = "chapter-a";
  const cutoff = new Date("2026-10-03T03:30:00.000Z");
  const member = {
    id: "member-a",
    firstName: "Asha",
    lastName: "A",
    company: "A Company",
    category: "Accounting",
    profile: null,
  };

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.findMembers.mockResolvedValue([member]);
    mocks.loadPublishedSeatingMembers.mockResolvedValue([member]);
    mocks.buildDesignationSlides.mockImplementation(async (slides) => {
      slides.slide_03_success_story = { name: "Asha A" };
    });
    mocks.buildRulesBasedSlides.mockImplementation(async (slides) => {
      slides.slide_37_champions = { members: [{ name: "Asha A" }] };
      return [{ code: "CHAMPION_PAGE_CAP_EXCEEDED", slideKey: "slide_37_champions", configuredCap: 1, requiredPages: 2 }];
    });
    mocks.buildDataDrivenSlides.mockImplementation(async (slides) => {
      slides.slide_01_welcome = { chapter_name: "Chapter A" };
    });
  });

  it("builds every export fact from one chapter, period request, seating snapshot, and cutoff", async () => {
    const body = { meetingDate: "2026-10-07", weeklyMembers: ["member-a"] };

    const result = await buildChapterGeneratedSlides(chapterId, body, cutoff);

    expect(mocks.findMembers).toHaveBeenCalledWith(expect.objectContaining({
      where: { status: "ACTIVE", chapterId },
    }));
    expect(mocks.buildDesignationSlides).toHaveBeenCalledWith(result.slides, chapterId);
    expect(mocks.loadPublishedSeatingMembers).toHaveBeenCalledWith(chapterId);
    expect(mocks.buildRulesBasedSlides).toHaveBeenCalledWith(
      result.slides,
      chapterId,
      [member],
      body,
      [member],
      cutoff,
    );
    expect(mocks.buildDataDrivenSlides).toHaveBeenCalledWith(result.slides, [member], body, chapterId);
    expect(result.slides).toMatchObject({
      slide_03_success_story: { name: "Asha A" },
      slide_37_champions: { members: [{ name: "Asha A" }] },
      slide_01_welcome: { chapter_name: "Chapter A" },
    });
    expect(result.warnings).toEqual([
      { code: "CHAMPION_PAGE_CAP_EXCEEDED", slideKey: "slide_37_champions", configuredCap: 1, requiredPages: 2 },
    ]);
  });

  it("generates Weekly and R&T with seated active members first, then creation time and ID order", async () => {
    const active = { ...member, chapterId, status: "ACTIVE" };
    const seated = { ...active, id: "seat-1", bniTotalMonths: 65, createdAt: new Date("2026-10-08T00:00:00Z") };
    // Database order, ID order, and creation order deliberately disagree.
    const rows = [
      { ...active, id: "uuid-a", createdAt: new Date("2026-10-05T00:00:00Z") },
      { ...active, id: "tie-2", createdAt: new Date("2026-10-06T00:00:00Z") },
      seated,
      { ...active, id: "inactive", status: "INACTIVE", createdAt: new Date("2026-09-01T00:00:00Z") },
      { ...active, id: "uuid-z", createdAt: new Date("2026-10-01T00:00:00Z") },
      { ...active, id: "tie-1", createdAt: new Date("2026-10-06T00:00:00Z") },
    ];
    mocks.findMembers.mockImplementation(async ({ where, select }: {
      where: { chapterId: string; status: string };
      select: Record<string, unknown>;
    }) => rows
      .filter((row) => row.chapterId === where.chapterId && row.status === where.status)
      // Honor Prisma's projection: omitted fields must not reach the resolver.
      // Profiles are null in this fixture, so no nested projection is needed.
      .map((row) => Object.fromEntries(Object.entries(row).filter(([field]) => select[field]))));
    mocks.loadPublishedSeatingMembers.mockResolvedValue([seated]);
    mocks.buildRulesBasedSlides.mockImplementation(buildRealRulesBasedSlides);

    const result = await buildChapterGeneratedSlides(chapterId, { meetingDate: "2026-10-07" }, cutoff);

    const cardIds = (slideKey: string) => (
      result.slides[slideKey]._cards as Array<{ member_id: string }>
    ).map((card) => card.member_id);
    const expectedIds = ["seat-1", "uuid-z", "uuid-a", "tie-1", "tie-2"];
    expect({
      weekly: cardIds("slide_46_weekly_presentation"),
      referralsAndTestimonials: cardIds("slide_66_referrals_testimonials"),
    }).toEqual({
      weekly: expectedIds,
      referralsAndTestimonials: expectedIds,
    });
    for (const key of ["slide_46_weekly_presentation", "slide_66_referrals_testimonials"]) {
      const cards = result.slides[key]._cards as Array<{ member_id: string; membership_tenure_text: string }>;
      expect(cards[0]).toMatchObject({ member_id: "seat-1", membership_tenure_text: "5 Years In BNI" });
      expect(cards[1].membership_tenure_text).toBe("");
    }
  });
});
