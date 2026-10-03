import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  findMembers: vi.fn(),
  buildDesignationSlides: vi.fn(),
  buildRulesBasedSlides: vi.fn(),
  buildDataDrivenSlides: vi.fn(),
  loadPublishedSeatingMembers: vi.fn(),
}));

vi.mock("@/lib/prisma", () => ({
  prisma: { member: { findMany: mocks.findMembers } },
}));
vi.mock("@/lib/ppt", () => ({
  buildDesignationSlides: mocks.buildDesignationSlides,
  buildRulesBasedSlides: mocks.buildRulesBasedSlides,
  buildDataDrivenSlides: mocks.buildDataDrivenSlides,
}));
vi.mock("@/lib/ppt/seating-members", () => ({
  loadPublishedSeatingMembers: mocks.loadPublishedSeatingMembers,
}));

import { buildChapterGeneratedSlides } from "../build-chapter-generated-slides";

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
});