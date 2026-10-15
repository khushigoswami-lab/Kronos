import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";

vi.mock("@/lib/prisma", () => ({ prisma: {
  chapter: { findUnique: vi.fn() }, member: { findMany: vi.fn() },
  memberProfile: { findMany: vi.fn(), count: vi.fn() },
  chapterDesignation: { findMany: vi.fn() }, roleDefinition: { findMany: vi.fn() },
  roleSlideMapping: { findMany: vi.fn(), findFirst: vi.fn() },
  slideDefinition: { findMany: vi.fn(), findUnique: vi.fn() },
  rawActivityData: { findMany: vi.fn() }, monthlyScore: { findMany: vi.fn() },
  chapterAudioTrack: { findUnique: vi.fn() }, meetingCompletion: { count: vi.fn() },
  chapterTheme: { findUnique: vi.fn() }, chapterThemePreset: { findFirst: vi.fn() },
} }));
// Seating is external published-snapshot I/O. All three chapter generators,
// recognition rules/count loader, designation wrapper/core and numbering run.
vi.mock("../seating-members", async importOriginal => ({
  ...await importOriginal<typeof import("../seating-members")>(),
  loadPublishedSeatingMembers: vi.fn().mockResolvedValue([]),
  loadMemberCardRosterPreflight: vi.fn().mockResolvedValue({ plannedCount: 0 }),
}));

import { prisma } from "@/lib/prisma";
import { buildChapterGeneratedSlides, applyGeneratedSlideDefinitionConfig } from "../build-chapter-generated-slides";
import { buildDesignationSlides } from "../generators/designation";
import { isEmptyDesignationSlide } from "../generators/designation-core.mjs";
import { fetchSlideNumbering } from "../slide-numbering.ts";
import type { SlideData } from "../types";

const TIERS = [
  ["slide_18_silver_club", 4], ["slide_18b_gold_club", 6],
  ["slide_19_vilfredo_club", 8], ["slide_20_double_diamond_club", 12],
  ["slide_20a_triple_diamond_club", 18], ["slide_20b_four_diamonds_club", 24],
  ["slide_21_green_smiley", 0],
] as const;
const CHAPTER = "recognition-contract";
const MONTHS = ["2026-09", "2026-08", "2026-07"];
function person(prefix: string, index: number, status = "ACTIVE") {
  return { id: `${prefix}-${index}`, firstName: prefix, lastName: String(index).padStart(2, "0"), status,
    company: "Fixture company", category: "Fixture category", profile: {
      memberPhotoUrl: process.env.K3_RECOGNITION_PHOTO ?? `/uploads/${prefix}-${index}.png`,
      photoCropX: 0.35, photoCropY: 0.6, photoCropZoom: 1.25,
    } };
}
type Query = { where?: { member?: { status?: string }; reportType?: string; reportMonth?: string;
  month?: string | { in: string[] }; roleDefinition?: { slideMappings?: { some?: { slideId?: string } } } };
  distinct?: unknown; select?: Record<string, unknown> };
function setup(key: string, minimum: number, slideType: string, holderCount: number,
  qualifyingCount: number, capacity: number, rect: boolean, inactiveOnly = false, mapped = true, template = "multi_person") {
  const holders = Array.from({ length: holderCount }, (_, i) => person("Holder", i, inactiveOnly ? "INACTIVE" : "ACTIVE"));
  const qualifiers = Array.from({ length: qualifyingCount }, (_, i) => person("Qualifier", i));
  const inactiveQualifier = person("Departed", 0, "INACTIVE");
  const role = { id: "role", name: "Recognition holders", displayMode: "ROLE_TITLE", maxPerSlide: capacity,
    maxSlidePages: 1, fieldsUnderPhoto: null, slideMappings: [{ slideId: key, templateKey: template, displayOrder: 0 }] };
  const assignments = holders.map((member, order) => ({ roleDefinitionId: role.id, member, roleDefinition: role, order, title: null }));
  vi.mocked(prisma.chapterDesignation.findMany).mockImplementation((async ({ where }: Query) => {
    const requested = where?.roleDefinition?.slideMappings?.some?.slideId;
    return !mapped || (requested && requested !== key) ? [] : assignments.filter(a =>
      !where?.member?.status || a.member.status === where.member.status);
  }) as never);
  vi.mocked(prisma.roleDefinition.findMany).mockResolvedValue(mapped && !holderCount ? [role] as never : []);
  vi.mocked(prisma.roleSlideMapping.findMany).mockResolvedValue(mapped ? [{ slideId: key, templateKey: template,
    roleDefinitionId: role.id, roleDefinition: { ...role, _count: { designations: inactiveOnly ? 0 : holderCount } } }] as never : []);
  const raw = minimum ? [...qualifiers, inactiveQualifier].map(member => ({ memberId: member.id, member,
    rawRowData: { lifetimeSponsorships: minimum }, referralsGiven: 0, oneToOnes: 0, visitorsInvited: 0, tyfcbValue: 0 })) : [];
  vi.mocked(prisma.rawActivityData.findMany).mockImplementation((async ({ where }: Query) =>
    where?.reportType === "MONTHLY" && where.reportMonth === "2026-10"
      ? raw.filter(r => !where.member?.status || r.member.status === where.member.status) : []) as never);
  const scores = minimum ? [] : [...qualifiers, inactiveQualifier].flatMap(member => MONTHS.map(month => ({
    month, memberId: member.id, member, totalScore: 90, colorStatus: "GREEN",
  })));
  vi.mocked(prisma.monthlyScore.findMany).mockImplementation((async ({ where, distinct }: Query) => {
    if (distinct) return MONTHS.map(month => ({ month }));
    const months = typeof where?.month === "object" ? where.month.in : [where?.month];
    return scores.filter(r => months.includes(r.month) && (!where?.member?.status || r.member.status === where.member.status));
  }) as never);
  const config = { title: "Saved recognition title", people: [{ name: "Stale saved person" }], _designation_layout_count: 1 };
  const def = { slideKey: key, templateKey: template, slideType, isEnabled: true, config };
  vi.mocked(prisma.slideDefinition.findMany).mockResolvedValue([{ slideKey: key, config }] as never);
  vi.mocked(prisma.chapterTheme.findUnique).mockResolvedValue(rect ? { settings: {
    chromeMode: "BASE_LAYOUT", photoShape: "rect", fontFamily: "Arial",
  } } as never : null);
  return { def, holders, qualifiers };
}
function pages(slides: Record<string, SlideData>, key: string) {
  return Object.entries(slides).filter(([id]) => id === key || new RegExp(`^${key}__\\d+$`).test(id));
}
async function generate(def: ReturnType<typeof setup>["def"]) {
  const result = await buildChapterGeneratedSlides(CHAPTER, { meetingDate: "2026-10-14" });
  applyGeneratedSlideDefinitionConfig(result.slides, [def]);
  return result.slides;
}
async function verifyAndCapture(id: string, def: ReturnType<typeof setup>["def"], slides: Record<string, SlideData>,
  expectedNames: string[], expectedPages: number, rect: boolean, expectedEmptyRole = expectedPages === 0) {
  const following = { slideKey: "after", slideType: "STATIC", templateKey: "title_only", isEnabled: true };
  const ranges = await fetchSlideNumbering(CHAPTER, [def, following]);
  expect(ranges[def.slideKey]).toEqual(expectedPages ? { start: 1, end: expectedPages } : { start: 0, end: 0 });
  expect(ranges.after).toEqual({ start: expectedPages + 1, end: expectedPages + 1 });
  const selected = Object.fromEntries(pages(slides, def.slideKey));
  // This is exactly the omission predicate used by preview (422) and export.
  const omitted = isEmptyDesignationSlide({ ...slides }, def.slideKey);
  expect(omitted).toBe(expectedEmptyRole);
  if (!process.env.K3_RECOGNITION_CAPTURE) return;
  mkdirSync(process.env.K3_RECOGNITION_CAPTURE, { recursive: true });
  writeFileSync(path.join(process.env.K3_RECOGNITION_CAPTURE, `${id}.json`), JSON.stringify({
    payload: { slides: { ...selected, after: { title: "After recognition" } },
      enabled: { [def.slideKey]: !omitted && expectedPages > 0, after: true }, slide_order: [def.slideKey, "after"],
      custom_slide_defs: [{ id: "after", template: "title_only", label: "After", fields: [] }] },
    key: def.slideKey, expectedNames, expectedPages, ranges,
    chapterTheme: rect ? { chromeMode: "BASE_LAYOUT", photoShape: "rect", fontFamily: "Arial" } : null,
  }, null, 2));
}

beforeEach(() => {
  vi.clearAllMocks(); vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-10-15T06:00:00Z"));
  vi.mocked(prisma.chapter.findUnique).mockResolvedValue({ name: "Fixture", meetingDay: "WEDNESDAY",
    timezone: "Asia/Kolkata", slipCutoffTimeOfDay: "21:30", settings: {} } as never);
  vi.mocked(prisma.member.findMany).mockResolvedValue([]);
  vi.mocked(prisma.memberProfile.findMany).mockResolvedValue([]);
  vi.mocked(prisma.memberProfile.count).mockResolvedValue(0);
  vi.mocked(prisma.roleSlideMapping.findFirst).mockResolvedValue(null);
  vi.mocked(prisma.slideDefinition.findUnique).mockResolvedValue(null);
  vi.mocked(prisma.chapterAudioTrack.findUnique).mockResolvedValue(null);
  vi.mocked(prisma.meetingCompletion.count).mockResolvedValue(0);
  vi.mocked(prisma.chapterThemePreset.findFirst).mockResolvedValue(null);
});
afterEach(() => vi.useRealTimers());

describe.each(["RULES_BASED", "DESIGNATION"])("real recognition precedence / %s", slideType => {
  it.each([{ count: 4, sizes: [2, 2] }, { count: 7, sizes: [4, 3] }, { count: 8, sizes: [4, 4] }])(
    "retains Champions-only $count holder pages and numbers the real fallback", async ({ count, sizes }) => {
      const { def, holders } = setup("slide_37_champions", 0, slideType, count, 0, 6, false, false, true, "champions_auto");
      const slides = await generate(def);
      const emitted = pages(slides, def.slideKey);
      expect(emitted.map(([, p]) => (p.members as unknown[]).length)).toEqual(sizes);
      expect(emitted.flatMap(([, p]) => (p.members as Array<{ name: string }>).map(p => p.name)))
        .toEqual(holders.map(p => `${p.firstName} ${p.lastName}`));
      expect((await fetchSlideNumbering(CHAPTER, [def]))[def.slideKey]).toEqual({ start: 1, end: 2 });
    });
  it("omits when any mapping is empty, even if a later mapping has active holders", async () => {
    const key = "slide_18_silver_club";
    const { def } = setup(key, 4, slideType, 5, 19, 2, false);
    const emptyRole = { id: "empty-role", name: "Empty role", maxPerSlide: 2,
      slideMappings: [{ slideId: key, templateKey: "multi_person", displayOrder: 0 }] };
    vi.mocked(prisma.roleDefinition.findMany).mockResolvedValue([emptyRole] as never);
    vi.mocked(prisma.roleSlideMapping.findMany).mockResolvedValue([
      { slideId: key, templateKey: "multi_person", roleDefinitionId: "empty-role",
        roleDefinition: { maxPerSlide: 2, _count: { designations: 0 } } },
      { slideId: key, templateKey: "multi_person", roleDefinitionId: "role",
        roleDefinition: { maxPerSlide: 2, _count: { designations: 5 } } },
    ] as never);
    const slides = await generate(def);
    expect(pages(slides, key)).toEqual([]);
    expect(isEmptyDesignationSlide({ ...slides }, key)).toBe(true);
    expect((await fetchSlideNumbering(CHAPTER, [def]))[key]).toEqual({ start: 0, end: 0 });
  });
  it("keeps an empty Champions mapping omitted even with positive PALMS winners", async () => {
    const { def } = setup("slide_37_champions", 0, slideType, 0, 0, 6, false);
    const winner = person("Winner", 0);
    vi.mocked(prisma.rawActivityData.findMany).mockImplementation((async ({ where }: Query) =>
      where?.reportType === "MONTHLY" && where.reportMonth === "2026-09"
        ? [{ memberId: winner.id, member: winner, referralsGiven: 2, oneToOnes: 0, visitorsInvited: 0, tyfcbValue: 0 }] : []) as never);
    const slides = await generate(def);
    expect(pages(slides, def.slideKey)).toEqual([]);
    expect(isEmptyDesignationSlide({ ...slides }, def.slideKey)).toBe(true);
    expect((await fetchSlideNumbering(CHAPTER, [def]))[def.slideKey]).toEqual({ start: 0, end: 0 });
  });
  it.each(TIERS)("%s omits an unassigned mapping despite nonempty qualifying data", async (key, min) => {
    const { def } = setup(key, min, slideType, 0, 4, 2, false);
    const slides = await generate(def);
    expect(pages(slides, key)).toEqual([]);
    await verifyAndCapture(`${slideType}-${key}-unassigned`, def, slides, [], 0, false);
  });
  it.each(TIERS)("%s omits an inactive-only mapping despite nonempty qualifying data", async (key, min) => {
    const { def } = setup(key, min, slideType, 3, 4, 2, false, true);
    const slides = await generate(def);
    expect(pages(slides, key)).toEqual([]);
    await verifyAndCapture(`${slideType}-${key}-inactive`, def, slides, [], 0, false);
  });
  describe.each([false, true])("rectangle=%s", rect => {
    it.each(TIERS)("%s uses rules without a mapping and excludes inactive qualifiers from page counts", async (key, min) => {
      const { def, qualifiers } = setup(key, min, slideType, 0, 10, 2, rect, false, false);
      const slides = await generate(def);
      const names = qualifiers.map(p => `${p.firstName} ${p.lastName}`);
      expect((slides[key].people as Array<{ name: string }>).map(p => p.name)).toEqual(names);
      // Ten active qualifiers fit the circle grid, but need two rectangles.
      // The inactive eleventh raw club row must not create another circle page.
      await verifyAndCapture(`${slideType}-${key}-unmapped-${rect}`, def, slides, names, rect ? 2 : 1, rect);
    });
    it.each(TIERS)("%s with neither mapping nor qualifying rules contributes no page", async (key, min) => {
      const { def } = setup(key, min, slideType, 0, 0, 2, rect, false, false);
      const slides = await generate(def);
      expect(pages(slides, key)).toEqual([]);
      await verifyAndCapture(`${slideType}-${key}-absent-${rect}`, def, slides, [], 0, rect, false);
    });
    it.each(TIERS)("%s replaces small role layout and every overflow page with qualifying data", async (key, min) => {
      const { def, qualifiers } = setup(key, min, slideType, 5, 19, 2, rect);
      const before: Record<string, SlideData> = {};
      await buildDesignationSlides(before, CHAPTER);
      expect(pages(before, key).map(([, p]) => (p.people as unknown[]).length)).toEqual([2, 2, 1]);
      expect(before[key]._designation_layout_count).toBe(2);
      const slides = await generate(def);
      expect(pages(slides, key)).toHaveLength(1);
      expect(slides[key]._designation_layout_count).toBeUndefined();
      const people = slides[key].people as Array<{ name: string; photo: string; photo_crop_x: number }>;
      const names = qualifiers.map(p => `${p.firstName} ${p.lastName}`);
      expect(people.map(p => p.name)).toEqual(names);
      expect(new Set(people.map(p => p.name)).size).toBe(19);
      expect(people.map(p => p.photo_crop_x)).toEqual(Array(19).fill(0.35));
      expect(people.every(p => p.photo.endsWith(".png"))).toBe(true);
      await verifyAndCapture(`${slideType}-${key}-rules-${rect}`, def, slides, names, rect ? 3 : 2, rect);
    });
    it.each(TIERS)("%s falls back to active holders and configured capacity when rules are empty", async (key, min) => {
      const { def, holders } = setup(key, min, slideType, 7, 0, 3, rect);
      const slides = await generate(def);
      const emitted = pages(slides, key);
      expect(emitted.map(([, p]) => (p.people as unknown[]).length)).toEqual([3, 2, 2]);
      const names = holders.map(p => `${p.firstName} ${p.lastName}`);
      expect(emitted.flatMap(([, p]) => (p.people as Array<{ name: string }>).map(p => p.name))).toEqual(names);
      expect(emitted.map(([, p]) => p._designation_layout_count)).toEqual([3, 3, 3]);
      await verifyAndCapture(`${slideType}-${key}-fallback-${rect}`, def, slides, names, 3, rect);
    });
  });
});
