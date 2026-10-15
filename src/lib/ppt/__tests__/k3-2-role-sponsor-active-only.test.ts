import { describe, it, expect, vi, beforeEach } from "vitest";

// Mock prisma BEFORE importing modules under test
vi.mock("@/lib/prisma", () => ({
  prisma: {
    chapterDesignation: { findMany: vi.fn() },
    roleDefinition: { findMany: vi.fn().mockResolvedValue([]) },
    slideDefinition: { findMany: vi.fn(), findUnique: vi.fn() },
    roleSlideMapping: { findMany: vi.fn() },
    seatingOrder: { findFirst: vi.fn() },
    seatingArrangement: { findMany: vi.fn() },
    member: { count: vi.fn(), findMany: vi.fn() },
    chapter: { findUnique: vi.fn() },
  },
}));

vi.mock("@/lib/ppt/rules-based-counts", () => ({
  loadRulesBasedCounts: vi.fn().mockResolvedValue({}),
}));

import { prisma } from "@/lib/prisma";
import { buildDesignationSlides } from "../generators/designation";
import { fetchSlideNumbering } from "../slide-numbering.ts";

const CHAPTER_ID = "chapter-1234";

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(prisma.seatingOrder.findFirst).mockResolvedValue(null as never);
  vi.mocked(prisma.seatingArrangement.findMany).mockResolvedValue([] as never);
  vi.mocked(prisma.member.count).mockResolvedValue(0 as never);
  vi.mocked(prisma.slideDefinition.findUnique).mockResolvedValue(null as never);
  vi.mocked(prisma.slideDefinition.findMany).mockResolvedValue([] as never);
});

describe("K3.2 SC1: buildDesignationSlides preserves source groups and renders ACTIVE members", () => {
  it("queries all assignments in the chapter so empty role sources survive filtering", async () => {
    vi.mocked(prisma.chapterDesignation.findMany).mockResolvedValue([
      {
        id: "d1",
        chapterId: CHAPTER_ID,
        roleDefinitionId: "role-1",
        order: 1,
        member: {
          id: "m-active",
          status: "ACTIVE",
          firstName: "Active",
          lastName: "Member",
          company: "Active Co",
          category: "Tech",
          profile: null,
        },
        roleDefinition: {
          id: "role-1",
          name: "Vice President",
          maxPerSlide: 1,
          maxSlidePages: null,
          displayMode: "COMPANY_INFO",
          fieldsUnderPhoto: null,
          displayOrder: 1,
          slideMappings: [
            {
              id: "map-1",
              slideId: "slide_vp",
              templateKey: "single_person",
              displayMode: "COMPANY_INFO",
              displayOrder: 1,
            },
          ],
        },
      } as any,
    ]);

    const slides: Record<string, any> = {};
    const filledRoles = await buildDesignationSlides(slides, CHAPTER_ID);

    expect(prisma.chapterDesignation.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          chapterId: CHAPTER_ID,
        },
      })
    );

    expect(filledRoles).toContain("Vice President");
    expect(slides.slide_vp).toBeDefined();
    expect(slides.slide_vp.name).toBe("Active Member");
  });
});

describe("K3.2 SC2: slide numbering counts only ACTIVE members", () => {
  it("passes member: { status: 'ACTIVE' } in roleDefinition designation count and sponsor query", async () => {
    vi.mocked(prisma.roleSlideMapping.findMany).mockResolvedValue([
      {
        slideId: "slide_sponsors",
        templateKey: "sponsor_video_sequence",
        roleDefinitionId: "role-sponsor",
        roleDefinition: {
          maxPerSlide: 8,
          maxSlidePages: null,
          _count: { designations: 1 },
        },
      },
    ] as any);

    vi.mocked(prisma.chapterDesignation.findMany).mockResolvedValue([
      {
        roleDefinitionId: "role-sponsor",
        member: {
          profile: { productServiceVideo: "uploads/sponsor.mp4" },
        },
      } as any,
    ]);

    const defs = [
      {
        slideKey: "slide_sponsors",
        slideType: "DESIGNATION",
        templateKey: "sponsor_video_sequence",
        isEnabled: true,
      },
    ];

    const result = await fetchSlideNumbering(CHAPTER_ID, defs);

    // Verifies roleSlideMapping query has the active member condition
    expect(prisma.roleSlideMapping.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        select: expect.objectContaining({
          roleDefinition: {
            select: {
              maxPerSlide: true,
              maxSlidePages: true,
              _count: {
                select: {
                  designations: {
                    where: { member: { status: "ACTIVE" } },
                  },
                },
              },
            },
          },
        }),
      })
    );

    // Verifies sponsor query checks member status ACTIVE
    expect(prisma.chapterDesignation.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          chapterId: CHAPTER_ID,
          roleDefinitionId: { in: ["role-sponsor"] },
          member: { status: "ACTIVE" },
        },
      })
    );

    // 1 sponsor + 1 video = 2 slides
    expect(result.slide_sponsors).toEqual({ start: 1, end: 2 });
  });
});
