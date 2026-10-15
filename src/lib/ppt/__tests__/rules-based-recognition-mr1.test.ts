// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import path from "node:path";
import { mkdirSync, writeFileSync } from "node:fs";
import printedNames from "../../../../ppt-service/tests/fixtures/recognition_printed_names.json";

vi.mock("@/lib/prisma", () => ({ prisma: {
  chapter: { findUnique: vi.fn() }, member: { findMany: vi.fn() },
  rawActivityData: { findMany: vi.fn() }, monthlyScore: { findMany: vi.fn() },
  roleSlideMapping: { findFirst: vi.fn() }, chapterDesignation: { findMany: vi.fn() },
} }));
vi.mock("../generators/birthdays.mjs", () => ({ generateBirthdaySlides: vi.fn() }));

import { prisma } from "@/lib/prisma";
import { buildRulesBasedSlides } from "../generators/rules-based";
import { applyGeneratedSlideDefinitionConfig } from "../build-chapter-generated-slides";
import { buildDesignationSlidesCore } from "../generators/designation-core.mjs";
import { buildSlideData, type DisplayMode, type MemberForSlide, type SlideData } from "../types";
const designationDeps = {
  buildSlideData: (template: string, members: MemberForSlide[], role: string, mode: string, fields?: unknown) =>
    buildSlideData(template, members, role, mode as DisplayMode, fields),
  resolveUploadPath: (url: string | null | undefined) => url ?? "",
  lookupCatalogTemplateKey: () => "multi_person",
};

const CHAPTER = "test-recognition";
const TIERS = [
  ["slide_18_silver_club", 4], ["slide_18b_gold_club", 6],
  ["slide_19_vilfredo_club", 8], ["slide_20_double_diamond_club", 12],
  ["slide_20a_triple_diamond_club", 18], ["slide_20b_four_diamonds_club", 24],
] as const;
const GREEN = "slide_21_green_smiley";
const upload = (file: string) => path.join(process.cwd(), "uploads", file);
function member(id: string, firstName: string, overrides: Partial<MemberForSlide> = {}): MemberForSlide & { id: string } {
  return { id, firstName, lastName: "Fixture", status: "ACTIVE", company: "Test Company",
    category: "Test Category", profile: { memberPhotoUrl: `/uploads/${id}.png`,
      companyName: "Test Profile Company", presentingCategory: "Test Profile Category" }, ...overrides };
}
type Person = ReturnType<typeof member>;
let clubs: Array<{ memberId: string; rawRowData: { lifetimeSponsorships: unknown }; member: Person }>;
let green: Array<{ memberId: string; totalScore: number; month: string; member: Person }>;
let assignments: Array<{ member: Person; roleDefinition: { name: string; maxPerSlide: number }; slideKey: string }>;
type Where = { reportMonth?: string; reportType?: string; member?: { status?: string }; colorStatus?: string;
  roleDefinition?: { slideMappings?: { some?: { slideId?: string } } } };

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-10-12T12:00:00Z"));
  vi.spyOn(console, "warn").mockImplementation(() => {});
  clubs = []; green = []; assignments = [];
  vi.mocked(prisma.chapter.findUnique).mockResolvedValue({ meetingDay: "WEDNESDAY",
    timezone: "Asia/Kolkata", slipCutoffTimeOfDay: "21:30" } as never);
  vi.mocked(prisma.member.findMany).mockResolvedValue([]);
  vi.mocked(prisma.roleSlideMapping.findFirst).mockResolvedValue(null);
  // Only model the external database boundary; name, tier, streak, cards and planner stay real.
  vi.mocked(prisma.rawActivityData.findMany).mockImplementation((async (args: { where?: Where }) => {
    const where = args.where ?? {};
    return where.reportMonth === "2026-10" && where.reportType === "MONTHLY"
      ? clubs.filter(row => !where.member?.status || row.member.status === where.member.status) : [];
  }) as never);
  vi.mocked(prisma.monthlyScore.findMany).mockImplementation((async (args: { where?: Where; distinct?: unknown }) => {
    if (args.distinct) return ["2026-09", "2026-08", "2026-07"].map(month => ({ month }));
    return green.filter(row => !args.where?.member?.status || row.member.status === args.where.member.status);
  }) as never);
  vi.mocked(prisma.chapterDesignation.findMany).mockImplementation((async (args: { where?: Where }) => {
    const where = args.where ?? {};
    const key = where.roleDefinition?.slideMappings?.some?.slideId;
    return assignments.filter(row => row.slideKey === key && (!where.member?.status || row.member.status === where.member.status));
  }) as never);
});
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

async function generate(slides: Record<string, SlideData> = {}) {
  await buildRulesBasedSlides(slides, CHAPTER, [], { meetingDate: "2026-10-14" }, []);
  return slides;
}
function people(slide: SlideData) { return slide.people as Array<Record<string, unknown>>; }
function streak(person: Person, score = 90) {
  return ["2026-09", "2026-08", "2026-07"].map(month => ({ month, memberId: person.id, totalScore: score, member: person }));
}
function assertNamesOnly(slide: SlideData) {
  for (const person of people(slide)) {
    for (const field of ["role", "subtitle", "company", "category", "assignment", "detail"])
      expect(person[field] ?? "").toBe("");
  }
}
function capture(name: string, slides: Record<string, SlideData>) {
  // Optional local evidence: capture the actual generator output, not an expected fixture.
  if (!process.env.LANE_D_CAPTURE) return;
  const directory = path.join(process.cwd(), "artifacts/ppt-tuesday-20261013/daytime/D/payloads");
  mkdirSync(directory, { recursive: true });
  writeFileSync(path.join(directory, `${name}.json`), `${JSON.stringify(slides, null, 2)}\n`);
}

describe("04A recognition cards", () => {
  it.each(["clubs", "green"] as const)("%s uses every shared control/prefix fixture as an ID tie against the printed name", async source => {
    for (const fixture of printedNames.normalization) {
      const roster = [member("z-tie", fixture.printed, { lastName: "" }),
        member("a-tie", fixture.raw, { lastName: "" })];
      clubs = source === "clubs" ? roster.map(person => ({ memberId: person.id, rawRowData: { lifetimeSponsorships: 4 }, member: person })) : [];
      green = source === "green" ? roster.flatMap(person => streak(person)) : [];
      const key = source === "clubs" ? TIERS[0][0] : GREEN;
      const slides = await generate();
      expect.soft(people(slides[key]).map(person => person.photo), fixture.id)
        .toEqual([upload("a-tie.png"), upload("z-tie.png")]);
    }
  });

  it.each([...TIERS, [GREEN, 0] as const])("%s shares Python control-whitespace and BOM ordering for native/profile names", async (key, min) => {
    for (const group of printedNames.groups) {
      const roster = group.members.map(row => member(row.id, row.profileName ? "Native" : row.name,
        row.profileName ? { profile: { displayFirstName: row.name, memberPhotoUrl: `/uploads/${row.id}.png` } } : {}));
      roster.push(member("off", "Aardvark", { status: "INACTIVE" }));
      clubs = key === GREEN ? [] : roster.map(person => ({ memberId: person.id, rawRowData: { lifetimeSponsorships: min }, member: person }));
      green = key === GREEN ? roster.flatMap((person, index) => streak(person, 100 - index)) : [];
      const slides = await generate();
      expect.soft(people(slides[key]).map(person => person.photo), group.id)
        .toEqual(group.expectedIds.map(id => upload(`${id}.png`)));
      assertNamesOnly(slides[key]);
      capture(`${key}-${group.id}-normal`, { [key]: slides[key] });
    }
  });

  it.each([...TIERS.map(([key]) => key), GREEN])("%s puts control-equivalent id ties across the designation page boundary", async key => {
    for (const group of printedNames.groups) {
      const roster = group.members.map(row => member(row.id, row.profileName ? "Native" : row.name,
        row.profileName ? { profile: { displayFirstName: row.name, memberPhotoUrl: `/uploads/${row.id}.png` } } : {}));
      roster.push(member("off", "Aardvark", { status: "INACTIVE" }));
      const role = { name: "Recognition Fixture", maxPerSlide: 2, displayMode: "ROLE_TITLE",
        slideMappings: [{ slideId: key, templateKey: "multi_person" }] };
      const slides: Record<string, SlideData> = {};
      buildDesignationSlidesCore(slides, [{ role, members: roster }], designationDeps);
      assignments = roster.map(person => ({ member: person, roleDefinition: role, slideKey: key }));
      await generate(slides);
      const pages = Object.entries(slides).filter(([id]) => id === key || id.startsWith(`${key}__`));
      expect.soft(pages.map(([, slide]) => people(slide).map(person => person.photo)), group.id)
        .toEqual(group.expectedPages.map(page => page.map(id => upload(`${id}.png`))));
      for (const [, slide] of pages) assertNamesOnly(slide);
      capture(`${key}-${group.id}-fallback`, Object.fromEntries(pages));
    }
  });

  it.each(["clubs", "green"] as const)("%s orders renderer-normalized names and display-equivalent id ties", async source => {
    const roster = [member("z", "Dr. Zoe"), member("z-tie", "Dr.Aaron"),
      member("a-tie", " DR\tAARON "), member("b", "DrAaron"), member("ca", "CA.Aaron"),
      member("dream", "Dream"), member("lower", "dr"), member("punct", "Dr,Aaron")];
    clubs = source === "clubs" ? roster.map(person => ({ memberId: person.id, rawRowData: { lifetimeSponsorships: 4 }, member: person })) : [];
    green = source === "green" ? roster.flatMap(person => streak(person)) : [];
    const key = source === "clubs" ? TIERS[0][0] : GREEN;
    const slides = await generate();
    expect(people(slides[key]).map(p => p.photo)).toEqual([
      upload("ca.png"), upload("lower.png"), upload("punct.png"), upload("a-tie.png"),
      upload("b.png"), upload("z-tie.png"), upload("z.png"), upload("dream.png"),
    ]);
    capture(`${source}-repair-normalized`, { [key]: slides[key] });
  });

  it.each([...TIERS.map(([key]) => key), GREEN])("%s sorts normalized names before fallback pagination and keeps generated roster/captions through saved config", async key => {
    const roster = [member("z", "Dr. Zoe"), member("z-tie", "Dr.Aaron"), member("a-tie", "DR\tAARON"),
      member("off", "Aardvark", { status: "INACTIVE" })];
    const role = { name: "Recognition", maxPerSlide: 2, displayMode: "ROLE_TITLE",
      slideMappings: [{ slideId: key, templateKey: "multi_person" }] };
    const slides: Record<string, SlideData> = {};
    buildDesignationSlidesCore(slides, [{ role, members: roster }], designationDeps);
    assignments = roster.map(person => ({ member: person, roleDefinition: role, slideKey: key }));
    await generate(slides);
    expect(people(slides[key]).map(p => p.photo)).toEqual([upload("a-tie.png"), upload("z-tie.png")]);
    expect(people(slides[`${key}__2`]).map(p => p.photo)).toEqual([upload("z.png")]);
    applyGeneratedSlideDefinitionConfig(slides, [{ slideKey: key, config: {
      people: [{ name: "Inactive Saved", photo: "", company: "Saved Company", category: "Saved Category" }],
      memberFields: { role: true, company: true, category: true }, roleDisplayMode: "COMPANY_INFO",
      memberCardFacts: [{ assignment: "Saved Role", company: "Saved Company", category: "Saved Category" }],
      company: "Saved Company", category: "Saved Category", subtitle: "Saved Subtitle", accent: "#123456",
    } }]);
    applyGeneratedSlideDefinitionConfig(slides, [{ slideKey: `${key}__2`, config: {
      people: [{ name: "Inactive Overflow", photo: "" }], memberFields: { company: true },
      memberCardFacts: [{ assignment: "Saved Role", category: "Saved Category", company: "Saved Company" }],
    } }]);
    const pages = Object.entries(slides).filter(([id]) => id === key || id.startsWith(`${key}__`));
    expect(pages.map(([, slide]) => people(slide).length)).toEqual([2, 1]);
    expect(pages.flatMap(([, slide]) => people(slide).map(p => p.photo))).toEqual([
      upload("a-tie.png"), upload("z-tie.png"), upload("z.png"),
    ]);
    for (const [, slide] of pages) {
      assertNamesOnly(slide);
      expect(slide.memberFields).toEqual({ role: false, category: false, company: false });
      expect(slide.roleDisplayMode).toBe("MEMBER_NAME");
      expect(slide.accent).toBe("#123456");
      expect(slide.company).toBeUndefined();
      expect(slide.category).toBeUndefined();
      expect(slide.subtitle).toBeUndefined();
      expect(slide.memberCardFacts).toEqual(people(slide).map(() => ({ assignment: "", category: "", company: "" })));
    }
    capture(`${key}-repair-config-fallback`, Object.fromEntries(pages));
  });

  it.each([...TIERS, [GREEN, 0] as const])("%s keeps normal generated roster authoritative after saved config", async (key, min) => {
    const roster = [member("z", "Zulu"), member("a", "alpha"), member("off", "Aardvark", { status: "INACTIVE" })];
    if (key === GREEN) green = roster.flatMap(person => streak(person));
    else clubs = roster.map(person => ({ memberId: person.id, rawRowData: { lifetimeSponsorships: min }, member: person }));
    const slides = await generate();
    const before = structuredClone(slides[key]);
    applyGeneratedSlideDefinitionConfig(slides, [{ slideKey: key, config: {
      people: [{ name: "Inactive Saved", photo: "", company: "Company" }],
      memberFields: { role: true, category: true, company: true },
      memberCardFacts: [{ assignment: "Role", category: "Category", company: "Company" }],
      roleDisplayMode: "COMPANY_INFO", accent: "#123456",
    } }]);
    expect(slides[key]).toEqual({ ...before, accent: "#123456" });
    capture(`${key}-repair-config-normal`, { [key]: slides[key] });
  });

  it.each([...TIERS.map(([key]) => key), GREEN])("%s cannot resurrect an empty generated group from saved people", async key => {
    const slides = await generate();
    applyGeneratedSlideDefinitionConfig(slides, [{ slideKey: key, config: {
      people: [{ name: "Inactive Saved", photo: "" }], title: "Saved", accent: "#123456",
    } }]);
    expect(slides[key]).toBeUndefined();
    expect(Object.keys(slides).filter(id => id.startsWith(`${key}__`))).toEqual([]);
  });

  it.each([...TIERS.map(([key]) => key), GREEN])("%s cannot restore inactive-only designation pages from saved config", async key => {
    const roster = [member("off", "Inactive", { status: "INACTIVE" })];
    const role = { name: "Recognition", maxPerSlide: 2,
      slideMappings: [{ slideId: key, templateKey: "multi_person" }] };
    const slides: Record<string, SlideData> = {};
    buildDesignationSlidesCore(slides, [{ role, members: roster }], designationDeps);
    assignments = roster.map(person => ({ member: person, roleDefinition: role, slideKey: key }));
    await generate(slides);
    const emptyGenerated = structuredClone(slides[key]);
    applyGeneratedSlideDefinitionConfig(slides, [{ slideKey: key, config: { people: [{ name: "Inactive Saved" }] } }]);
    // An explicitly empty role is absent, including after config fallback.
    expect(slides[key]).toBeUndefined();
    expect(slides[key]).toEqual(emptyGenerated);
  });

  it.each(TIERS)("%s uses displayed-name A-Z rather than lifetime count, with ACTIVE members and photos", async (key, min) => {
    const roster = [member("z", "Zulu"), member("d", "Dr. Kathan"), member("a", "alpha"),
      member("off", "Aardvark", { status: "INACTIVE" }), member("leave", "Aardvark", { status: "ON_LEAVE" })];
    clubs = roster.map((person, index) => ({ memberId: person.id,
      rawRowData: { lifetimeSponsorships: index === 0 ? min + 1 : min }, member: person }));
    const slides = await generate();
    expect(Object.keys(slides).filter(id => TIERS.some(([tier]) => id === tier))).toEqual([key]);
    expect(people(slides[key]).map(p => p.name)).toEqual(["alpha Fixture", "Dr. Kathan Fixture", "Zulu Fixture"]);
    expect(people(slides[key]).map(p => p.photo)).toEqual([upload("a.png"), upload("d.png"), upload("z.png")]);
    assertNamesOnly(slides[key]);
    capture(key, { [key]: slides[key] });
  });

  it.each(["clubs", "green"] as const)("%s sorts the exact displayed name, falls back per name part, and breaks case-insensitive ties by id", async source => {
    const roster = [
      member("z-tie", "Native Z", { profile: { memberPhotoUrl: "/uploads/z-tie.png", displayFirstName: "same", displayLastName: "Fixture" } }),
      member("d", "Native D", { profile: { memberPhotoUrl: "/uploads/d.png", displayFirstName: " Dr. Kathan ", displayLastName: " " } }),
      member("a-tie", "Native A", { profile: { memberPhotoUrl: "/uploads/a-tie.png", displayFirstName: "Same" } }),
      member("a", "alpha", { company: "", category: "", profile: null }),
      member("b", "beta", { company: "", profile: { memberPhotoUrl: null, displayFirstName: " ", displayLastName: "Display" } }),
    ];
    clubs = source === "clubs" ? roster.map(person => ({ memberId: person.id, rawRowData: { lifetimeSponsorships: 4 }, member: person })) : [];
    green = source === "green" ? roster.flatMap((person, index) => streak(person, 100 - index)) : [];
    const slide = (await generate())[source === "clubs" ? TIERS[0][0] : GREEN];
    expect(people(slide).map(p => p.name)).toEqual(["alpha Fixture", "beta Display", "Dr. Kathan Fixture", "Same Fixture", "same Fixture"]);
    expect(people(slide).map(p => p.photo)).toEqual(["", "", upload("d.png"), upload("a-tie.png"), upload("z-tie.png")]);
    assertNamesOnly(slide);
    capture(`${source}-display-names`, { [source === "clubs" ? TIERS[0][0] : GREEN]: slide });
  });

  it("Green Smiley ignores scores when ordering the whole 18-member group and excludes inactive streaks", async () => {
    const roster = Array.from({ length: 18 }, (_, index) => member(`test-${index}`, `Test ${String(18 - index).padStart(2, "0")}`));
    green = [...roster.flatMap((person, index) => streak(person, 100 - index)), ...streak(member("inactive", "A", { status: "INACTIVE" }), 100)];
    const slide = (await generate())[GREEN];
    expect(people(slide).map(p => p.name)).toEqual(Array.from({ length: 18 }, (_, index) => `Test ${String(index + 1).padStart(2, "0")} Fixture`));
    assertNamesOnly(slide);
    capture("green-18", { [GREEN]: slide });
  });

  it.each([...TIERS.map(([key]) => key), GREEN])("%s rebuilds designation fallback before pagination with ACTIVE members, name-only captions and photos", async key => {
    const roster = [member("z", "Zulu"), member("off", "Aardvark", { status: "INACTIVE" }),
      member("d", "Dr. Kathan"), member("a", "alpha", { company: "", category: "", profile: null }),
      member("p", "Native", { profile: { memberPhotoUrl: "/uploads/p.png", displayFirstName: "Beta" } })];
    const role = { name: "Recognition Fixture", maxPerSlide: 2, displayMode: "ROLE_TITLE",
      fieldsUnderPhoto: { role: false, category: true, company: true },
      slideMappings: [{ slideId: key, templateKey: "multi_person" }] };
    const slides: Record<string, SlideData> = {};
    // Real designation builder supplies the pre-generated fallback pages.
    buildDesignationSlidesCore(slides, [{ role, members: roster }], designationDeps);
    assignments = roster.map(person => ({ member: person, roleDefinition: role, slideKey: key }));
    await generate(slides);
    const pages = Object.entries(slides).filter(([id]) => id === key || id.startsWith(`${key}__`));
    expect(pages.map(([, slide]) => people(slide).length)).toEqual([2, 2]);
    expect(pages.flatMap(([, slide]) => people(slide).map(p => p.name))).toEqual(["alpha Fixture", "Beta Fixture", "Dr. Kathan Fixture", "Zulu Fixture"]);
    for (const [, slide] of pages) {
      assertNamesOnly(slide);
      expect(slide.memberFields).toEqual({ role: false, company: false, category: false });
      for (const fact of (slide.memberCardFacts ?? []) as Array<Record<string, unknown>>)
        expect(fact).toEqual({ assignment: "", company: "", category: "" });
    }
    capture(`${key}-designation`, Object.fromEntries(pages));
  });

  it("removes legacy designation-role captions while retaining each name and photo", async () => {
    const key = TIERS[0][0];
    const roster = [member("z", "Zulu", { subRoleTitle: "Test Recognition Role" }), member("a", "alpha", { subRoleTitle: "Test Recognition Role" })];
    const role = { name: "Test Recognition Role", maxPerSlide: 8, displayMode: "ROLE_TITLE",
      slideMappings: [{ slideId: key, templateKey: "multi_person" }] };
    const slides: Record<string, SlideData> = {};
    buildDesignationSlidesCore(slides, [{ role, members: roster }], designationDeps);
    expect(people(slides[key])[0].role).toBe("Test Recognition Role");
    assignments = roster.map(person => ({ member: person, roleDefinition: role, slideKey: key }));
    await generate(slides);
    expect(people(slides[key]).map(p => p.name)).toEqual(["alpha Fixture", "Zulu Fixture"]);
    expect(people(slides[key]).map(p => p.photo)).toEqual([upload("a.png"), upload("z.png")]);
    assertNamesOnly(slides[key]);
  });

  it("replaces every stale designation page when PALMS supplies a club group", async () => {
    const key = TIERS[0][0];
    const slides = { [key]: { people: [{ name: "Old", role: "Old Company" }] }, [`${key}__2`]: { people: [{ name: "Stale" }] } };
    clubs = [{ memberId: "new", rawRowData: { lifetimeSponsorships: 4 }, member: member("new", "Test New") }];
    await generate(slides);
    expect(Object.keys(slides).filter(id => id.startsWith(key))).toEqual([key]);
    expect(people(slides[key]).map(p => p.name)).toEqual(["Test New Fixture"]);
  });
});
