import { beforeEach, describe, expect, it, vi } from "vitest";
import { writeFileSync } from "node:fs";
import path from "node:path";

vi.mock("@/lib/prisma", () => ({ prisma: {
  chapter: { findUnique: vi.fn() }, member: { findMany: vi.fn() },
  rawActivityData: { findMany: vi.fn() }, monthlyScore: { findMany: vi.fn() },
  roleSlideMapping: { findFirst: vi.fn() }, chapterDesignation: { findMany: vi.fn() },
} }));
vi.mock("../generators/birthdays.mjs", () => ({ generateBirthdaySlides: vi.fn() }));

import { prisma } from "@/lib/prisma";
import { buildDesignationSlidesCore } from "../generators/designation-core.mjs";
import { buildRulesBasedSlides } from "../generators/rules-based";
import { buildSlideData, type DisplayMode, type MemberForSlide, type SlideData } from "../types";

function capture(slideKey: string, count: number, capacity: number, slides: Record<string, SlideData>) {
  // The Python geometry test consumes actual post-rebuild payloads. It creates
  // a fresh C: directory and a fictional portrait before running this suite.
  if (!process.env.K3_FOLLOWUP_CAPTURE_DIR) return;
  const configs = Object.entries(slides)
    .filter(([key]) => key === slideKey || key.startsWith(`${slideKey}__`))
    .map(([key, data]) => ({ template: "multi_person", _origin_id: key, data }));
  writeFileSync(path.join(process.env.K3_FOLLOWUP_CAPTURE_DIR, `${slideKey}-${count}-${capacity}.json`),
    JSON.stringify(configs), { flag: "wx" });
}

function fixtureMembers(count: number) {
  return Array.from({ length: count }, (_, index) => ({ id: `member-${index}`,
    firstName: "Fixture", lastName: String(index).padStart(2, "0"), status: "ACTIVE",
    company: "", category: "", profile: { memberPhotoUrl: process.env.K3_FOLLOWUP_PHOTO_PATH ?? null,
      photoCropX: 0.35, photoCropY: 0.6, photoCropZoom: 1.25 } }));
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(prisma.chapter.findUnique).mockResolvedValue({ meetingDay: "WEDNESDAY",
    timezone: "Asia/Kolkata", slipCutoffTimeOfDay: "21:30" } as never);
  vi.mocked(prisma.member.findMany).mockResolvedValue([]);
  vi.mocked(prisma.roleSlideMapping.findFirst).mockResolvedValue(null);
  vi.mocked(prisma.rawActivityData.findMany).mockResolvedValue([]);
  vi.mocked(prisma.monthlyScore.findMany).mockResolvedValue([]);
});

describe("controller integration: worker452 recognition fallback retains physical role capacity", () => {
  it.each(["slide_18_silver_club", "slide_21_green_smiley"])("%s retains the core's safe 7+6+6 plan at capacity ten", async slideKey => {
    const members = fixtureMembers(19);
    const role = { name: "Recognition", maxPerSlide: 10, displayMode: "MEMBER_NAME",
      slideMappings: [{ slideId: slideKey, templateKey: "multi_person" }] };
    vi.mocked(prisma.chapterDesignation.findMany).mockImplementation((async (query: {
      where: { roleDefinition?: { slideMappings?: { some?: { slideId?: string } } } };
    }) => query.where.roleDefinition?.slideMappings?.some?.slideId === slideKey
      ? members.map(member => ({ member, roleDefinition: role })) : []) as never);
    const slides: Record<string, SlideData> = {};
    buildDesignationSlidesCore(slides, [{ role, members }], {
      buildSlideData: (template: string, page: MemberForSlide[], name: string, mode: string) =>
        buildSlideData(template, page, name, mode as DisplayMode),
      resolveUploadPath: (url: string | null | undefined) => url ?? "",
      lookupCatalogTemplateKey: () => undefined,
    });
    const pages = () => Object.entries(slides).filter(([key]) => key === slideKey || key.startsWith(`${slideKey}__`))
      .map(([, page]) => page);
    expect(pages().map(page => (page.people as unknown[]).length)).toEqual([7, 6, 6]);
    await buildRulesBasedSlides(slides, "fixture", [], { meetingDate: "2026-10-14" }, []);
    expect(pages().map(page => (page.people as unknown[]).length)).toEqual([7, 6, 6]);
    expect(pages().flatMap(page => page.people as unknown[])).toHaveLength(19);
    expect(pages().map(page => page._designation_layout_count)).toEqual([7, 7, 7]);
    expect(pages().flatMap(page => (page.people as Array<{ name: string }>).map(person => person.name)))
      .toEqual(members.map(member => `Fixture ${member.lastName}`));
    capture(slideKey, 19, 10, slides);
  });

  describe.each(["slide_18_silver_club", "slide_21_green_smiley"])("%s rebuilt layout metadata", slideKey => {
    it.each([
      { count: 4, capacity: 8, wanted: [4], layout: undefined },
      { count: 7, capacity: 8, wanted: [7], layout: undefined },
      { count: 8, capacity: 8, wanted: [8], layout: undefined },
      { count: 10, capacity: 10, wanted: [5, 5], layout: 5 },
      { count: 3, capacity: 2, wanted: [2, 1], layout: 2 },
    ])("$count holders at capacity $capacity replace stale pages and layout count", async ({ count, capacity, wanted, layout }) => {
      const members = fixtureMembers(count);
      const role = { maxPerSlide: capacity };
      vi.mocked(prisma.chapterDesignation.findMany).mockImplementation((async (query: {
        where: { roleDefinition?: { slideMappings?: { some?: { slideId?: string } } } };
      }) => query.where.roleDefinition?.slideMappings?.some?.slideId === slideKey
        ? members.map(member => ({ member, roleDefinition: role })) : []) as never);
      const slides: Record<string, SlideData> = {
        [slideKey]: { title: "Recognition", _designation_layout_count: 3,
          people: [{ name: "Stale holder" }] },
        [`${slideKey}__2`]: { people: [{ name: "Stale extra page" }] },
        [`${slideKey}__9`]: { people: [{ name: "Stale trailing page" }] },
      };
      await buildRulesBasedSlides(slides, "fixture", [], { meetingDate: "2026-10-14" }, []);
      const pages = Object.entries(slides).filter(([key]) => key === slideKey || key.startsWith(`${slideKey}__`))
        .map(([, page]) => page);
      expect(pages.map(page => (page.people as unknown[]).length)).toEqual(wanted);
      expect(pages.map(page => page._designation_layout_count)).toEqual(wanted.map(() => layout));
      expect(pages.flatMap(page => (page.people as Array<{ name: string }>).map(person => person.name)))
        .toEqual(members.map(member => `Fixture ${member.lastName}`));
      expect(pages.flatMap(page => page.people as unknown[])).toEqual(members.map(member => ({
        name: `Fixture ${member.lastName}`, photo: process.env.K3_FOLLOWUP_PHOTO_PATH ?? "",
        photo_crop_x: 0.35, photo_crop_y: 0.6, photo_crop_zoom: 1.25,
      })));
      expect(pages.map(page => page.memberCardFacts)).toEqual(wanted.map(size =>
        Array.from({ length: size }, () => ({ assignment: "", category: "", company: "" }))));
      capture(slideKey, count, capacity, slides);
    });
  });
});
