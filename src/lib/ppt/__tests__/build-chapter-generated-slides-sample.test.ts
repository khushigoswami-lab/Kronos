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

beforeEach(() => {
  vi.clearAllMocks();
  mocks.findMembers.mockResolvedValue([]);
  mocks.loadPublishedSeatingMembers.mockResolvedValue(null);
  mocks.buildDesignationSlides.mockResolvedValue([]);
  mocks.buildRulesBasedSlides.mockResolvedValue([]);
  mocks.buildDataDrivenSlides.mockResolvedValue(undefined);
});

describe("BSAMPLE buildChapterGeneratedSlides sample option", () => {
  it("BSAMPLE asks the designation builder for placeholders when sample mode is on", async () => {
    const result = await buildChapterGeneratedSlides("chapter-a", {}, undefined, { samplePlaceholders: true });
    expect(mocks.buildDesignationSlides).toHaveBeenCalledTimes(1);
    expect(mocks.buildDesignationSlides).toHaveBeenCalledWith(result.slides, "chapter-a", { samplePlaceholders: true });
  });

  it.each([[undefined], [{}], [{ samplePlaceholders: false }]])("BSAMPLE keeps the exact two-argument call for options %j", async (options) => {
    await buildChapterGeneratedSlides("chapter-a", {}, undefined, options);
    expect(mocks.buildDesignationSlides.mock.calls[0]).toHaveLength(2);
  });
});
