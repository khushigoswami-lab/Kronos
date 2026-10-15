import { beforeEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({
  designations: vi.fn(), definitions: vi.fn(), mappings: vi.fn(),
  members: vi.fn(), chapter: vi.fn(),
}));
vi.mock("@/lib/prisma", () => ({ prisma: {
  chapterDesignation: { findMany: db.designations },
  roleDefinition: { findMany: vi.fn().mockResolvedValue([]) },
  slideDefinition: { findMany: db.definitions, findUnique: vi.fn().mockResolvedValue(null) },
  roleSlideMapping: { findMany: db.mappings }, member: { findMany: db.members },
  chapter: { findUnique: db.chapter },
} }));
// Only unrelated generators/roster I/O are mocked. The designation wrapper,
// core, buildChapterGeneratedSlides and saved-config application are real.
vi.mock("@/lib/ppt", async () => ({
  buildDesignationSlides: (await import("../generators/designation")).buildDesignationSlides,
  buildRulesBasedSlides: vi.fn().mockResolvedValue([]),
  buildDataDrivenSlides: vi.fn().mockResolvedValue(undefined),
}));
vi.mock("@/lib/ppt/seating-members", () => ({
  loadPublishedSeatingMembers: vi.fn().mockResolvedValue(null),
  loadMemberCardRosterPreflight: vi.fn().mockResolvedValue({ plannedCount: 0 }),
}));
vi.mock("@/lib/ppt/rules-based-counts", () => ({ loadRulesBasedCounts: vi.fn().mockResolvedValue({}) }));

import { applyGeneratedSlideDefinitionConfig, buildChapterGeneratedSlides } from "../build-chapter-generated-slides";
import { fetchSlideNumbering } from "../slide-numbering.ts";
import { isEmptyDesignationSlide } from "../generators/designation-core.mjs";

const chapterId = "chapter-fixture";
type Member = ReturnType<typeof member>;
function member(id: string, status = "ACTIVE", video: string | null = null) {
  return { id, status, firstName: id, lastName: "Person", company: "Fixture", category: "Fixture",
    profile: { memberPhotoUrl: `/uploads/${id}.jpg`, productServiceVideo: video } };
}
function setup(slideKey: string, templateKey: string, members: Member[], config: Record<string, unknown> = {}) {
  const role = { id: "role-fixture", name: "Fixture Role", maxPerSlide: 6, maxSlidePages: null,
    displayMode: "COMPANY_INFO", fieldsUnderPhoto: null, displayOrder: 1,
    slideMappings: [{ slideId: slideKey, templateKey, displayOrder: 0 }] };
  const rows = members.map((entry, order) => ({ id: `designation-${entry.id}`, chapterId,
    memberId: entry.id, roleDefinitionId: role.id, title: null, order, member: entry, roleDefinition: role }));
  db.designations.mockImplementation(async (query: { where?: { member?: { status: string } } }) =>
    rows.filter(row => !query.where?.member?.status || row.member.status === query.where.member.status));
  db.members.mockResolvedValue(members.filter(entry => entry.status === "ACTIVE"));
  db.definitions.mockResolvedValue([{ slideKey, config }]);
  db.mappings.mockResolvedValue([{ slideId: slideKey, templateKey, roleDefinitionId: role.id,
    roleDefinition: { maxPerSlide: 6, maxSlidePages: null,
      _count: { designations: members.filter(entry => entry.status === "ACTIVE").length } } }]);
  return { slideKey, config, slideType: "DESIGNATION", templateKey, isEnabled: true };
}
beforeEach(() => {
  vi.clearAllMocks(); db.chapter.mockResolvedValue(null); db.members.mockResolvedValue([]);
  db.designations.mockResolvedValue([]); db.definitions.mockResolvedValue([]); db.mappings.mockResolvedValue([]);
});

describe("KFIX-449 real generated role / saved-config integration", () => {
  it.each(["single_person", "multi_person", "champions_auto", "sponsor_video_sequence", "sponsor_card"])(
    "never resurrects an all-departed %s role from saved names/photos/video", async templateKey => {
      const definition = setup("slide_03_success_story", templateKey, [member("Departed", "INACTIVE")], {
        name: "Departed Person", photo: "/uploads/departed.jpg", members: [{ name: "Departed Person" }],
        people: [{ name: "Departed Person" }], sponsor_videos: { Departed: "/uploads/departed.mp4" },
        title: "Saved title", accent: "#123456",
      });
      const result = await buildChapterGeneratedSlides(chapterId, {});
      // Spread must retain source metadata, while normal slide iteration/JSON
      // must not treat it as a generated page or publish departed data.
      const slides = { ...result.slides };
      applyGeneratedSlideDefinitionConfig(slides, [definition, { ...definition, slideKey: `${definition.slideKey}__2` }]);
      expect(Object.keys(slides)).toEqual([]);
      expect(JSON.stringify(slides)).toBe("{}");
      expect((await fetchSlideNumbering(chapterId, [definition]))[definition.slideKey]).toEqual({ start: 0, end: 0 });
    });

  it("preserves genuinely config-backed absent mappings and custom STATIC content", async () => {
    const result = await buildChapterGeneratedSlides(chapterId, {});
    applyGeneratedSlideDefinitionConfig(result.slides, [
      { slideKey: "slide_03_success_story", config: { name: "Configured Guest", photo: "/uploads/guest.jpg" } },
      { slideKey: "custom_static", config: { title: "Static fixture", people: [{ name: "Custom Guest" }] } },
    ]);
    expect(result.slides.slide_03_success_story.name).toBe("Configured Guest");
    expect(result.slides.custom_static.people).toEqual([{ name: "Custom Guest" }]);
  });

  it("keeps active role members authoritative through config application", async () => {
    const definition = setup("slide_03_success_story", "single_person", [member("Departed", "INACTIVE"), member("Active")], {
      name: "Departed Person", photo: "/uploads/departed.jpg", title: "Saved title",
    });
    const result = await buildChapterGeneratedSlides(chapterId, {});
    applyGeneratedSlideDefinitionConfig(result.slides, [definition]);
    expect(result.slides.slide_03_success_story).toMatchObject({ name: "Active Person", title: "Saved title" });
    expect(JSON.stringify(result.slides)).not.toContain("Departed");
  });

  it("retains serialized role photo geometry through saved config and overflow", async () => {
    const definition = setup("slide_12_membership_committee", "champions_auto",
      [member("A"), member("B"), member("C"), member("D")], { _designation_layout_count: 8 });
    const result = await buildChapterGeneratedSlides(chapterId, {});
    applyGeneratedSlideDefinitionConfig(result.slides, [definition]);
    const pages = Object.values(JSON.parse(JSON.stringify(result.slides))) as Array<{
      members: unknown[]; _designation_layout_count: number;
    }>;
    expect(pages.map(page => page.members.length)).toEqual([2, 2]);
    expect(pages.map(page => page._designation_layout_count)).toEqual([4, 4]);
  });

  it("keeps empty assignment omission authoritative if a later writer supplies champion data", async () => {
    const definition = setup("slide_37_champions", "champions_auto", [member("Departed", "INACTIVE")], {
      members: [{ name: "Departed Person" }], title: "Saved role title", showTimer: false,
    });
    const result = await buildChapterGeneratedSlides(chapterId, {});
    result.slides.slide_37_champions = { title: "Most Referrals", members: [{ name: "Active Winner" }], _champion_source: "PALMS" };
    applyGeneratedSlideDefinitionConfig(result.slides, [definition]);
    // Owner contract: zero ACTIVE holders always wins. Both preview and export
    // consult this predicate, and saved config must not decorate/revive it.
    expect(isEmptyDesignationSlide({ ...result.slides }, definition.slideKey)).toBe(true);
    expect(result.slides.slide_37_champions.showTimer).toBeUndefined();
    expect((await fetchSlideNumbering(chapterId, [definition]))[definition.slideKey]).toEqual({ start: 0, end: 0 });
  });
});

describe("KFIX-449 numbering versus actual designation generation", () => {
  const cases = [
    { label: "zero active", members: [member("Departed", "INACTIVE", "/uploads/old.mp4")], config: { sponsor_videos: { Departed: "/uploads/old-slot.mp4" } }, units: [] },
    { label: "one config-only video", members: [member("A")], config: { sponsor_videos: { A: "/uploads/slot.mp4" } }, units: ["name", "video"] },
    { label: "one profile video", members: [member("A", "ACTIVE", "/uploads/profile.mp4")], config: {}, units: ["name", "video"] },
    { label: "config overrides profile without double count", members: [member("A", "ACTIVE", "/uploads/profile.mp4")], config: { sponsor_videos: { A: "/uploads/slot.mp4" } }, units: ["name", "video"] },
    { label: "mixed config/profile and inactive", members: [member("A"), member("B", "ACTIVE", "/uploads/b.mp4"), member("C"), member("Departed", "INACTIVE")], config: { sponsor_videos: { A: "/uploads/a.mp4", B: "/uploads/override.mp4", Departed: "/uploads/old.mp4" } }, units: ["name", "video", "name", "video", "name"] },
    { label: "blank/invalid config falls back to profile", members: [member("A", "ACTIVE", "/uploads/a.mp4"), member("B"), member("C", "ACTIVE", "/uploads/c.mp4")], config: { sponsor_videos: { A: "  ", B: false, C: 7 } }, units: ["name", "video", "name", "name", "video"] },
    { label: "one with no videos", members: [member("A")], config: {}, units: ["name"] },
  ];
  it.each(cases)("$label", async ({ members, config, units }) => {
    const definition = setup("slide_49_silver_sponsor_announce", "sponsor_video_sequence", members, config);
    const result = await buildChapterGeneratedSlides(chapterId, {});
    applyGeneratedSlideDefinitionConfig(result.slides, [definition]);
    expect(Object.values(result.slides).map(slide => slide.__unit)).toEqual(units);
    const defs = [definition, { slideKey: "static_after", slideType: "STATIC", templateKey: "title_only", isEnabled: true }];
    const numbering = await fetchSlideNumbering(chapterId, defs);
    expect(numbering[definition.slideKey]).toEqual(units.length ? { start: 1, end: units.length } : { start: 0, end: 0 });
    expect(numbering.static_after).toEqual({ start: units.length + 1, end: units.length + 1 });
    expect(JSON.stringify(result.slides)).not.toContain("Departed");
  });

  it.each(["multi_person", "champions_auto"])("%s 1..8 counts match generated balanced pages", async templateKey => {
    const chunks = [[1], [2], [3], templateKey === "champions_auto" ? [2, 2] : [4], [5], [6], [4, 3], [4, 4]];
    for (let count = 1; count <= 8; count++) {
      const definition = setup("fixture_role", templateKey, Array.from({ length: count }, (_, index) => member(`Active-${index}`)));
      const result = await buildChapterGeneratedSlides(chapterId, {});
      const pages = Object.values(result.slides);
      expect(pages.map(page => ((page.members ?? page.people) as unknown[]).length), `count ${count}`).toEqual(chunks[count - 1]);
      expect((await fetchSlideNumbering(chapterId, [definition])).fixture_role).toEqual({ start: 1, end: pages.length });
    }
  });

  it("counts per-slide sponsor overrides independently when two mappings share a role", async () => {
    const first = setup("sponsor_first", "sponsor_video_sequence", [member("A")], { sponsor_videos: { A: "/uploads/a.mp4" } });
    const second = { ...first, slideKey: "sponsor_second", config: {} };
    const rows = await db.designations({ where: { chapterId } });
    rows[0].roleDefinition.slideMappings.push({ slideId: second.slideKey, templateKey: second.templateKey, displayOrder: 1 });
    db.definitions.mockResolvedValue([first, second]);
    db.mappings.mockResolvedValue([first, second].map(def => ({
      slideId: def.slideKey, templateKey: def.templateKey, roleDefinitionId: "role-fixture",
      roleDefinition: { maxPerSlide: 6, maxSlidePages: null, _count: { designations: 1 } },
    })));
    const result = await buildChapterGeneratedSlides(chapterId, {});
    expect(Object.keys(result.slides)).toEqual(["sponsor_first", "sponsor_first__2", "sponsor_second"]);
    expect(await fetchSlideNumbering(chapterId, [first, second])).toEqual({
      sponsor_first: { start: 1, end: 2 }, sponsor_first__2: { start: 2, end: 2 }, sponsor_second: { start: 3, end: 3 },
    });
  });
});
