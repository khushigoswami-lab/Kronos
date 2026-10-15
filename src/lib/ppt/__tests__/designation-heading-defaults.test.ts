import path from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import roleMetadata from "@/lib/roles/__tests__/fixtures/canonical-kronos-role-metadata.json";
import mappingMetadata from "@/lib/roles/__tests__/fixtures/canonical-kronos-role-mapping-metadata.json";

const mocks = vi.hoisted(() => ({
  findDesignations: vi.fn(),
  findSlideDefinitions: vi.fn(),
  findChapter: vi.fn(),
}));

// Only database I/O is replaced; the role grouping, generator core, member
// payload builder, and saved-config application are the production functions.
vi.mock("@/lib/prisma", () => ({
  prisma: {
    chapterDesignation: { findMany: mocks.findDesignations },
    roleDefinition: { findMany: vi.fn().mockResolvedValue([]) },
    slideDefinition: { findMany: mocks.findSlideDefinitions },
    chapter: { findUnique: mocks.findChapter },
  },
}));

import { buildDesignationSlides } from "../generators/designation";
import { applyGeneratedSlideDefinitionConfig } from "../build-chapter-generated-slides";
import type { SlideData } from "../types";

function roleFixture(slug: string) {
  const role = roleMetadata.roles.find((entry) => entry.slug === slug)!;
  return {
    ...role,
    id: slug,
    fieldsUnderPhoto: null,
    slideMappings: mappingMetadata.mappings
      .filter((entry) => entry.roleSlug === slug)
      .map((entry) => ({
        slideId: entry.sourceSlideKey,
        templateKey: entry.sourceTemplateKey,
        displayMode: entry.displayMode,
        displayOrder: entry.displayOrder,
      })),
  };
}

const visitorRole = roleFixture("visitor-host-team-members");
const trainingRole = roleFixture("training-announcement");
const members = Array.from({ length: 9 }, (_, index) => ({
  id: `member-${index + 1}`,
  firstName: "Imported",
  lastName: `Name ${index + 1}`,
  company: "Imported company",
  category: "Imported category",
  profile: {
    displayFirstName: "iOS",
    displayLastName: `McDonald ${index + 1}`,
    companyName: "eBay / IBM SME",
    presentingCategory: "IT / SaaS",
    bniCategory: "Technology > Software",
    companyLogoUrl: null,
    memberPhotoUrl: `/uploads/chapters/fixture/member-${index + 1}.jpg`,
    photoCropX: 12,
    photoCropY: 34,
    photoCropZoom: 1.25,
    productServiceVideo: null,
  },
}));

function assignments(role: typeof visitorRole) {
  return members.map((member, index) => ({
    roleDefinitionId: role.id,
    roleDefinition: role,
    member,
    title: index === 0 ? "VP / BNI SME" : null,
    order: index,
  }));
}

const definitions = [
  { slideKey: "slide_15_visitor_host_members", config: {} },
  { slideKey: "slide_76_training_announcement", config: {} },
];

async function generate() {
  const slides: Record<string, SlideData> = {};
  const autoFilledRoles = await buildDesignationSlides(slides, "fixture-chapter");
  return { slides, autoFilledRoles };
}

describe("designation heading defaults from stored role metadata", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.findDesignations.mockResolvedValue([
      ...assignments(visitorRole),
      ...assignments(trainingRole),
    ]);
    mocks.findSlideDefinitions.mockResolvedValue(definitions);
    mocks.findChapter.mockResolvedValue({ settings: {} });
  });

  it("corrects the two legacy headings with empty saved config on base and overflow pages", async () => {
    const { slides } = await generate();
    applyGeneratedSlideDefinitionConfig(slides, definitions);

    expect(Object.fromEntries(Object.entries(slides).map(([key, data]) => [key, data.title])))
      .toEqual({
        slide_15_visitor_host_members: "Visitor Host Team - Members",
        slide_15_visitor_host_members__2: "Visitor Host Team - Members",
        slide_76_training_announcement: "Training Announcement",
        slide_76_training_announcement__2: "Training Announcement",
    });
  });

  it.each([1, 8])("corrects headings without adding overflow for %i assigned members", async (count) => {
    mocks.findDesignations.mockResolvedValue([
      ...assignments(visitorRole).slice(0, count),
      ...assignments(trainingRole).slice(0, count),
    ]);
    const { slides } = await generate();
    applyGeneratedSlideDefinitionConfig(slides, definitions);

    expect(Object.keys(slides)).toEqual([
      "slide_15_visitor_host_members",
      "slide_76_training_announcement",
    ]);
    expect(slides.slide_15_visitor_host_members.title).toBe("Visitor Host Team - Members");
    expect(slides.slide_76_training_announcement.title).toBe("Training Announcement");
    expect(slides.slide_76_training_announcement.people).toHaveLength(count);
  });

  it("preserves assignment order, member text, photos, crops, and stored role identities", async () => {
    const rows = [...assignments(visitorRole), ...assignments(trainingRole)];
    const savedRows = structuredClone(rows);
    mocks.findDesignations.mockResolvedValue(rows);
    const { slides, autoFilledRoles } = await generate();

    for (const slideKey of ["slide_15_visitor_host_members", "slide_76_training_announcement"]) {
      expect((slides[slideKey].people as unknown[]).length).toBe(5);
      expect((slides[`${slideKey}__2`].people as unknown[]).length).toBe(4);
      const people = [
        ...(slides[slideKey].people as unknown[]),
        ...(slides[`${slideKey}__2`].people as unknown[]),
      ];
      expect(people).toEqual(Array.from({ length: 9 }, (_, index) => ({
        name: `iOS McDonald ${index + 1}`,
        assignment: index === 0 ? "VP / BNI SME" : "",
        role: index === 0 ? "VP / BNI SME" : "",
        company: "eBay / IBM SME",
        category: "IT / SaaS",
        photo: path.join(process.cwd(), "uploads", "chapters", "fixture", `member-${index + 1}.jpg`),
        photo_crop_x: 12,
        photo_crop_y: 34,
        photo_crop_zoom: 1.25,
      })));
    }
    expect(autoFilledRoles).toEqual(["Visitor Host team - Members", "Training announcement "]);
    expect(rows).toEqual(savedRows);
  });

  it("keeps explicit saved titles authoritative on every generated page", async () => {
    const { slides } = await generate();
    const savedPeople = structuredClone(Object.fromEntries(
      Object.entries(slides).map(([key, data]) => [key, data.people]),
    ));
    applyGeneratedSlideDefinitionConfig(slides, definitions.map((definition) => ({
      ...definition,
      config: { title: "iOS / BNI custom heading", people: [{ name: "Stale member" }] },
    })));

    for (const [key, data] of Object.entries(slides)) {
      expect(data.title).toBe("iOS / BNI custom heading");
      expect(data.people).toEqual(savedPeople[key]);
    }
  });

  it.each([
    ["slide_unrelated_role", "VP / BNI SME team"],
    ["slide_unrelated_role", "Visitor Host team - Members"],
    ["slide_unrelated_role", "Training announcement "],
    ["slide_15_visitor_host_members", "VP / BNI SME team"],
    ["slide_76_training_announcement", "iOS / BNI custom role"],
  ])("preserves the heading %s for role %s outside the exact default mapping", async (slideId, name) => {
    const role = { ...visitorRole, name, slideMappings: [{ ...visitorRole.slideMappings[0], slideId }] };
    mocks.findDesignations.mockResolvedValue(assignments(role));
    const { slides } = await generate();

    expect(slides[slideId].title).toBe(name);
    expect(slides[`${slideId}__2`].title).toBe(name);
  });
});
