import { describe, expect, it } from "vitest";
import { buildSlideData, type DisplayMode, type MemberForSlide } from "../types";
import { isMemberFields } from "../member-fields.mjs";
import { buildDesignationSlidesCore } from "../generators/designation-core.mjs";
import legacy from "./fixtures/member-fields-legacy-1e8dc972.json";

const member: MemberForSlide = { firstName: "Alex", lastName: "Reed", company: "Fallback Studio", category: "Fallback Category", subRoleTitle: " Team Guide ", profile: { memberPhotoUrl: null, companyName: " Acorn Studio ", bniCategory: "Services > Design", presentingCategory: "" } };
const choices = [{}, { role: true }, { category: true }, { company: true }, { category: true, company: true }];
const crop = { photo_crop_x: null, photo_crop_y: null, photo_crop_zoom: null };
const modes = ["ROLE_TITLE", "COMPANY_INFO", "MEMBER_NAME", "COMPANY_ONLY", "BLANK"] as const;

describe("strict five effective under-photo modes", () => {
  it.each(choices)("accepts %j", (fields) => expect(isMemberFields(fields)).toBe(true));
  it("unspecified and explicitly false fields are off; echo is not normalized", () => {
    const fields = { role: false, category: false, company: true };
    expect(isMemberFields(fields)).toBe(true);
    expect(buildSlideData("single_person", [member], "Team", "BLANK", fields).memberFields).toEqual(fields);
  });
  it.each([null, [], true, "role", { name: true }, { company: 1 }, { role: null }, { company: "true" }, { role: true, category: true }, { role: true, company: true }, { role: true, category: true, company: true }])("rejects %j", (fields) => expect(isMemberFields(fields)).toBe(false));
  it("rejects non-JSON objects and inherited flags", () => {
    for (const value of [new Date(), new Map(), Object.create({ role: true })]) expect(isMemberFields(value)).toBe(false);
  });
});

describe("G4 exact payload and null legacy", () => {
  it.each(["single_person", "side_by_side", "multi_person", "sponsor_card", "presenter_card", "champions_auto"])("null leaves %s legacy unchanged in all modes", (template) => {
    for (const mode of modes) expect(buildSlideData(template, [member], "Team", mode, null)).toEqual(buildSlideData(template, [member], "Team", mode));
  });
  it("pins a no-setting legacy snapshot", () => {
    expect(buildSlideData("single_person", [member], "Team", "COMPANY_INFO")).toEqual({ name: "Alex Reed", role: "", subtitle: "Acorn Studio", company: "Acorn Studio", category: "Design", photo: "", ...crop });
    expect(buildSlideData("multi_person", [member], "Team", "COMPANY_INFO")).toEqual({ title: "Team", roleDisplayMode: "COMPANY_INFO", people: [{ name: "Alex Reed", assignment: "Team Guide", company: "Acorn Studio", category: "Design", role: "Acorn Studio", photo: "", ...crop }] });
  });
  it("equals all 30 recorded starting-source payloads with null or absent settings", () => {
    expect(legacy.sha).toBe("1e8dc9720ca5c37f4086fb922ffc2ea7e586a69d");
    for (const [key, expected] of Object.entries(legacy.cases)) {
      const [template, mode] = key.split("/");
      expect(buildSlideData(template, [member], "Team", mode as typeof modes[number])).toEqual(expected);
      expect(buildSlideData(template, [member], "Team", mode as typeof modes[number], null)).toEqual(expected);
    }
  });
  for (const template of ["single_person", "side_by_side", "multi_person", "sponsor_card"]) {
    it.each(choices)(`${template} sends only selected keys for %j and empty subtitle`, (fields) => {
      const selected = { ...("role" in fields ? { role: "Team Guide" } : {}), ...("category" in fields ? { category: "Design" } : {}), ...("company" in fields ? { company: "Acorn Studio" } : {}) };
      const person = { name: "Alex Reed", photo: "", ...crop, subtitle: "", ...selected };
      for (const mode of modes) {
        const expected = template === "multi_person" ? {
          title: "Team", roleDisplayMode: mode, memberFields: fields, people: [person],
          memberCardFacts: [{ assignment: "Team Guide", category: "Design", company: "Acorn Studio" }],
        } : { memberFields: fields, ...person };
        expect(buildSlideData(template, [member], "Team", mode, fields)).toEqual(expected);
      }
    });
  }
  it("uses resolveRoleSubtitle, including its deliberately empty fallback", () => {
    expect(buildSlideData("sponsor_card", [{ ...member, subRoleTitle: null }], "President", "ROLE_TITLE", { role: true }).role).toBe("");
  });
  it("does not fall back to category for explicitly selected missing company", () => {
    expect(buildSlideData("single_person", [{ ...member, company: "", profile: null }], "Team", "COMPANY_INFO", { company: true })).toMatchObject({ company: "", subtitle: "" });
  });
  it("keeps presenter/champions independent of role flags", () => {
    for (const template of ["presenter_card", "champions_auto"]) expect(buildSlideData(template, [member], "Team", "COMPANY_INFO", { company: true })).toEqual(buildSlideData(template, [member], "Team", "COMPANY_INFO"));
  });
  it("forwards saved role flags to every generated page", () => {
    const slides = {};
    buildDesignationSlidesCore(
      slides,
      [{ role: { name: "Team", maxPerSlide: 2, fieldsUnderPhoto: { category: true, company: true }, slideMappings: [{ slideId: "fixture", templateKey: "multi_person" }] }, members: [member, member, member] }],
      {
        buildSlideData: (templateKey: string, members: unknown[], roleName: string, displayMode: string, fieldsUnderPhoto?: Parameters<typeof buildSlideData>[4]) =>
          buildSlideData(
            templateKey,
            members as Parameters<typeof buildSlideData>[1],
            roleName,
            displayMode as DisplayMode,
            fieldsUnderPhoto
          ),
        resolveUploadPath: () => "",
        lookupCatalogTemplateKey: () => undefined,
      }
    );
    expect(Object.values(slides)).toHaveLength(2);
    for (const data of Object.values(slides)) expect(data).toMatchObject({ memberFields: { category: true, company: true } });
  });
});
