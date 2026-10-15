import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  designations: vi.fn(),
  slideDefinitions: vi.fn(),
  chapter: vi.fn(),
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    chapterDesignation: { findMany: mocks.designations },
    roleDefinition: { findMany: vi.fn().mockResolvedValue([]) },
    slideDefinition: { findMany: mocks.slideDefinitions },
    chapter: { findUnique: mocks.chapter },
  },
}));

import { buildDesignationSlides } from "../generators/designation";
import type { SlideData } from "../types";

beforeEach(() => {
  vi.clearAllMocks();
  mocks.slideDefinitions.mockResolvedValue([]);
  mocks.chapter.mockResolvedValue({ settings: {} });
  mocks.designations.mockResolvedValue([{
    title: null,
    member: {
      id: "member-a", firstName: "Asha", lastName: "Shah", company: "Acme", category: "Consulting",
      profile: null,
    },
    roleDefinition: {
      name: "Secretary Treasurer",
      maxPerSlide: 1,
      maxSlidePages: null,
      displayMode: "COMPANY_INFO",
      displayOrder: 1,
      slideMappings: [{
        slideId: "slide_70_st_report_2",
        templateKey: null,
        displayMode: "COMPANY_INFO",
        displayOrder: 0,
      }],
    },
  }]);
});

describe("designation canonical template fallback", () => {
  it("keeps a nullable historical designation mapping renderable through its canonical template", async () => {
    const slides: Record<string, SlideData> = {};

    await buildDesignationSlides(slides, "chapter-a");

    expect(slides).toHaveProperty("slide_70_st_report_2");
    expect(slides.slide_70_st_report_2).toMatchObject({ _template_key: "title_only" });
  });
});
