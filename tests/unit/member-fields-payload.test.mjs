import { test } from "node:test";
import assert from "node:assert/strict";
import { buildSlideData } from "../../src/lib/ppt/types.ts";
import { isMemberFields } from "../../src/lib/ppt/member-fields.mjs";
import { buildDesignationSlidesCore } from "../../src/lib/ppt/generators/designation-core.mjs";

const member = { firstName: "Alex", lastName: "Reed", company: "Acorn Studio", category: "Design", subRoleTitle: "Team Guide", profile: null };
const choices = [{}, { role: true }, { category: true }, { company: true }, { category: true, company: true }];
for (const template of ["single_person", "side_by_side", "multi_person", "sponsor_card"]) {
  for (const flags of choices) {
    test(`native payload ${template}: ${JSON.stringify(flags)}`, () => {
      const result = buildSlideData(template, [member], "Team", "BLANK", flags);
      assert.deepEqual(result.memberFields, flags);
      const person = template === "multi_person" ? result.people[0] : result;
      assert.equal(person.subtitle, "");
      assert.equal(person.name, "Alex Reed");
      for (const field of ["role", "category", "company"]) {
        assert.equal(Object.hasOwn(person, field), flags[field] === true);
        if (flags[field]) assert.equal(person[field], { role: "Team Guide", category: "Design", company: "Acorn Studio" }[field]);
      }
    });
  }
}
test("native strict modes and null legacy", () => {
  for (const value of [null, [], new Date(), { role: true, category: true }, { role: true, company: true }, { company: 1 }, { name: true }]) assert.equal(isMemberFields(value), false);
  assert.equal(isMemberFields({ role: false, company: true }), true);
  for (const mode of ["ROLE_TITLE", "COMPANY_INFO", "MEMBER_NAME", "COMPANY_ONLY", "BLANK"]) {
    assert.deepEqual(buildSlideData("single_person", [member], "Team", mode, null), buildSlideData("single_person", [member], "Team", mode));
  }
});
test("native designation pagination forwards the same saved choice", () => {
  const slides = {};
  buildDesignationSlidesCore(slides, [{ role: { name: "Team", maxPerSlide: 2, fieldsUnderPhoto: { company: true }, slideMappings: [{ slideId: "fixture", templateKey: "multi_person" }] }, members: [member, member, member] }], { buildSlideData, resolveUploadPath: () => "", lookupCatalogTemplateKey: () => undefined });
  assert.equal(Object.values(slides).length, 2);
  for (const data of Object.values(slides)) assert.deepEqual(data.memberFields, { company: true });
});
