import { beforeEach, describe, expect, it, vi } from "vitest";

const queries = vi.hoisted(() => ({
  designations: vi.fn(),
  slideDefinitions: vi.fn(),
  chapter: vi.fn(),
}));

// Only replace database I/O. The designation wrapper, core and buildSlideData
// remain real so dropping the fifth argument changes the final Python payload.
vi.mock("@/lib/prisma", () => ({
  prisma: {
    chapterDesignation: { findMany: queries.designations },
    roleDefinition: { findMany: vi.fn().mockResolvedValue([]) },
    slideDefinition: { findMany: queries.slideDefinitions },
    chapter: { findUnique: queries.chapter },
  },
}));

import { buildDesignationSlides } from "../generators/designation";
import type { DisplayMode, MemberForSlide, SlideData } from "../types";
import legacy from "./fixtures/member-fields-legacy-1e8dc972.json";

const modes: DisplayMode[] = ["ROLE_TITLE", "COMPANY_INFO", "MEMBER_NAME", "COMPANY_ONLY", "BLANK"];
const templates = ["single_person", "side_by_side", "multi_person", "sponsor_card"];
const choices: { name: string; fields: Record<string, boolean>; captions: SlideData }[] = [
  { name: "Name", fields: {}, captions: {} },
  { name: "Name + Role", fields: { role: true }, captions: { role: "Team Guide" } },
  { name: "Name + Category", fields: { category: true }, captions: { category: "Design" } },
  { name: "Name + Company", fields: { company: true }, captions: { company: "Acorn Studio" } },
  { name: "Name + Category + Company", fields: { category: true, company: true }, captions: { category: "Design", company: "Acorn Studio" } },
];
const crop = { photo_crop_x: 0.2, photo_crop_y: 0.7, photo_crop_zoom: 1.4 };

function rows(template: string, fields: unknown, mode: DisplayMode, count = 3, roleId = "team") {
  const role = {
    id: roleId, name: "Team", maxPerSlide: 3, maxSlidePages: null as number | null,
    displayMode: mode, displayOrder: 1,
    ...(fields === undefined ? {} : { fieldsUnderPhoto: fields }),
    slideMappings: [{ slideId: roleId, templateKey: template, displayOrder: 0, displayMode: "COMPANY_INFO" }],
  };
  return Array.from({ length: count }, (_, index) => ({
    roleDefinitionId: roleId, roleDefinition: role, title: " Team Guide ", order: index,
    member: {
      id: `member-${index + 1}`, firstName: "Source", lastName: "Name",
      company: "Fallback Studio", category: "Fallback Category",
      profile: {
        memberPhotoUrl: null, photoCropX: 0.2, photoCropY: 0.7, photoCropZoom: 1.4,
        companyLogoUrl: null, companyName: " Acorn Studio ",
        presentingCategory: "", bniCategory: "Services > Design", productServiceVideo: null,
        displayFirstName: " Alex ", displayLastName: ` Reed ${index + 1} `,
      },
    } as MemberForSlide,
  }));
}

beforeEach(() => {
  vi.clearAllMocks();
  queries.slideDefinitions.mockResolvedValue([]);
  queries.chapter.mockResolvedValue({ settings: {} });
});

describe("real designation wrapper forwards saved under-photo selections", () => {
  for (const template of templates) {
    it.each(choices)(`${template}: $name reaches exact Python keys on every page`, async ({ fields, captions }) => {
      for (const mode of modes) {
        queries.designations.mockResolvedValue(rows(template, fields, mode, 7));
        const slides: Record<string, SlideData> = {};
        expect(await buildDesignationSlides(slides, "fixture-chapter")).toEqual(["Team"]);

        const people = Array.from({ length: 7 }, (_, index) => ({
          name: `Alex Reed ${index + 1}`, photo: "", ...crop, subtitle: "", ...captions,
        }));
        const expected: Record<string, SlideData> = template === "multi_person"
          ? {
            team: { title: "Team", roleDisplayMode: mode, memberFields: fields, people: people.slice(0, 3), memberCardFacts: Array.from({ length: 3 }, () => ({ assignment: "Team Guide", category: "Design", company: "Acorn Studio" })), _template_key: template },
            team__2: { title: "Team", roleDisplayMode: mode, memberFields: fields, people: people.slice(3, 5), memberCardFacts: Array.from({ length: 2 }, () => ({ assignment: "Team Guide", category: "Design", company: "Acorn Studio" })), _template_key: template },
            team__3: { title: "Team", roleDisplayMode: mode, memberFields: fields, people: people.slice(5, 7), memberCardFacts: Array.from({ length: 2 }, () => ({ assignment: "Team Guide", category: "Design", company: "Acorn Studio" })), _template_key: template },
          }
          : Object.fromEntries(people.map((person, index) => [
            index === 0 ? "team" : `team__${index + 1}`,
            { memberFields: fields, ...person, _template_key: template },
          ]));
        if (template === "multi_person") {
          // Seven holders at capacity three share their 3+2+2 page grid.
          for (const page of Object.values(expected)) page._designation_layout_count = 3;
        }
        expect(slides).toEqual(expected);
      }
    });
  }

  it("preserves explicitly false flags in memberFields without leaking unselected keys", async () => {
    const fields = { role: false, category: false, company: true };
    queries.designations.mockResolvedValue(rows("single_person", fields, "ROLE_TITLE", 1));
    const slides: Record<string, SlideData> = {};
    await buildDesignationSlides(slides, "fixture-chapter");
    expect(slides).toEqual({
      team: { name: "Alex Reed 1", photo: "", ...crop, subtitle: "", company: "Acorn Studio", memberFields: fields, _template_key: "single_person" },
    });
  });

  it("keeps v1 source facts aligned with distinct members on every derived page", async () => {
    const input = rows("multi_person", {}, "BLANK", 7);
    input.forEach((entry, index) => {
      entry.title = `Guide ${index + 1}`;
      entry.member.profile!.companyName = `Studio ${index + 1}`;
    });
    queries.designations.mockResolvedValue(input);
    const slides: Record<string, SlideData> = {};
    await buildDesignationSlides(slides, "fixture-chapter");
    const facts = Array.from({ length: 7 }, (_, index) => ({ assignment: `Guide ${index + 1}`, category: "Design", company: `Studio ${index + 1}` }));
    expect(slides.team.memberCardFacts).toEqual(facts.slice(0, 3));
    expect(slides.team__2.memberCardFacts).toEqual(facts.slice(3, 5));
    expect(slides.team__3.memberCardFacts).toEqual(facts.slice(5, 7));
    for (const slide of Object.values(slides)) {
      for (const person of slide.people as SlideData[]) expect(Object.keys(person).sort()).toEqual(["name", "photo", "photo_crop_x", "photo_crop_y", "photo_crop_zoom", "subtitle"]);
    }
  });
});

describe("real designation wrapper retains legacy and independent generators", () => {
  for (const fields of [null, undefined]) {
    it(`${fields === null ? "null" : "absent"} matches all 30 saved legacy payloads`, async () => {
      for (const [key, payload] of Object.entries(legacy.cases)) {
        const [template, mode] = key.split("/");
        const fixtureRows = rows(template, fields, mode as DisplayMode, 1);
        fixtureRows[0].member = {
          ...fixtureRows[0].member, firstName: "Alex", lastName: "Reed",
          profile: {
            ...fixtureRows[0].member.profile, memberPhotoUrl: null,
            photoCropX: null, photoCropY: null, photoCropZoom: null,
            displayFirstName: null, displayLastName: null,
          },
        };
        queries.designations.mockResolvedValue(fixtureRows);
        const slides: Record<string, SlideData> = {};
        await buildDesignationSlides(slides, "fixture-chapter");
        expect(slides).toEqual({ team: { ...payload, _template_key: template } });
      }
    });
  }

  it.each([null, {}, { category: true, company: true }])("keeps every champion in ordered capacity-clamped pages with %j", async (fields) => {
    const winners = rows("champions_auto", fields, "COMPANY_INFO", 14, "champions");
    winners[0].roleDefinition.maxPerSlide = 9;
    winners[0].roleDefinition.maxSlidePages = 1;
    queries.chapter.mockResolvedValue({ settings: { championsMaxSlidePages: 2 } });
    queries.designations.mockResolvedValue(winners);
    const slides: Record<string, SlideData> = {};
    await buildDesignationSlides(slides, "fixture-chapter");
    const members = Array.from({ length: 14 }, (_, index) => ({
      name: `Alex Reed ${index + 1}`, role: "Acorn Studio", company: "Acorn Studio", photo: "", ...crop,
    }));
    expect(slides).toEqual({
      champions: { members: members.slice(0, 5), _template_key: "champions_auto", _designation_layout_count: 5 },
      champions__2: { members: members.slice(5, 10), _template_key: "champions_auto", _designation_layout_count: 5 },
      champions__3: { members: members.slice(10, 14), _template_key: "champions_auto", _designation_layout_count: 5 },
    });
  });

  it("keeps role groups separate and sponsor video units interleaved with unchanged presenter cards", async () => {
    const sponsors = rows("sponsor_video_sequence", { role: true }, "COMPANY_INFO", 2, "sponsors");
    const presenters = rows("presenter_card", { company: true }, "COMPANY_INFO", 1, "presenter");
    queries.designations.mockResolvedValue([sponsors[0], presenters[0], sponsors[1]]);
    queries.slideDefinitions.mockResolvedValue([{
      slideKey: "sponsors", config: { sponsor_videos: { "member-1": "fixture-slot-video.mp4" } },
    }]);
    const slides: Record<string, SlideData> = {};
    expect(await buildDesignationSlides(slides, "fixture-chapter")).toEqual(["Team", "Team"]);
    expect(slides).toEqual({
      sponsors: { __unit: "name", name: "Alex Reed 1", photo: "", ...crop, company: " Acorn Studio ", category: "Design", _template_key: "sponsor_video_sequence" },
      sponsors__2: { __unit: "video", video_path: "fixture-slot-video.mp4", _template_key: "sponsor_video_sequence" },
      sponsors__3: { __unit: "name", name: "Alex Reed 2", photo: "", ...crop, company: " Acorn Studio ", category: "Design", _template_key: "sponsor_video_sequence" },
      presenter: { name: "Alex Reed 1", photo: "", ...crop, company: " Acorn Studio ", category: "Design", _template_key: "presenter_card" },
    });
  });
});
