// Unit tests for sample-placeholders.mjs (pure, DB-free) and its use with the real
// designation core. Run with: node --test tests/unit/sample-placeholders.test.mjs

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import {
  SAMPLE_CATEGORY,
  SAMPLE_COMPANY,
  SAMPLE_FILENAME_PREFIX,
  applySamplePlaceholders,
  isSampleDeckFilename,
  sampleHolderCount,
  samplePlaceholderMembers,
} from "../../src/lib/ppt/generators/sample-placeholders.mjs";
import { buildDesignationSlidesCore } from "../../src/lib/ppt/generators/designation-core.mjs";

const role = (over = {}) => ({
  name: "Role",
  allowMultiple: false,
  maxPerSlide: 8,
  isActive: true,
  displayMode: "COMPANY_INFO",
  slideMappings: [{ slideId: "slide_x", templateKey: "single_person" }],
  ...over,
});
const real = (first, last, status = "ACTIVE") => ({
  id: `id-${first}`, firstName: first, lastName: last, status, company: "Real Co", category: "Real",
  subRoleTitle: null, profile: { memberPhotoUrl: "/uploads/real.jpg" },
});
// A stand-in for buildSlideData: it keeps what a real slide shows (name, company, photo).
const deps = {
  buildSlideData: (_template, members) => ({
    people: members.map((m) => ({ name: `${m.firstName} ${m.lastName}`, company: m.company, photo: m.profile?.memberPhotoUrl ?? "" })),
  }),
  resolveUploadPath: (url) => url ?? "",
  lookupCatalogTemplateKey: () => undefined,
};
const run = (groups) => {
  const slides = {};
  buildDesignationSlidesCore(slides, groups, deps);
  return slides;
};

test("SAMPLE-PURE every placeholder is clearly fake: Title Case name, no id, no photo, no profile", () => {
  const holders = samplePlaceholderMembers(3);
  assert.deepEqual(holders.map((h) => `${h.firstName} ${h.lastName}`), ["Sample Holder 1", "Sample Holder 2", "Sample Holder 3"]);
  for (const holder of holders) {
    assert.equal(Object.hasOwn(holder, "id"), false);
    assert.equal(holder.profile, null);
    assert.equal(holder.status, "ACTIVE");
    assert.equal(holder.subRoleTitle, null);
    assert.equal(holder.company, SAMPLE_COMPANY);
    assert.equal(holder.category, SAMPLE_CATEGORY);
    assert.match(`${holder.firstName} ${holder.lastName}`, /^Sample Holder [1-9]$/);
  }
  assert.deepEqual(samplePlaceholderMembers(0), []);
});

test("SAMPLE-PURE holder counts follow the role and its templates", () => {
  const cases = [
    [{ allowMultiple: false, maxPerSlide: 8 }, ["multi_person"], 1],
    [{ allowMultiple: undefined, maxPerSlide: 8 }, ["sponsor_video_sequence"], 1],
    [{ allowMultiple: true, maxPerSlide: 8 }, ["single_person"], 1],
    [{ allowMultiple: true, maxPerSlide: 8 }, ["sponsor_card", "presenter_card"], 1],
    [{ allowMultiple: true, maxPerSlide: 2 }, ["sponsor_video_sequence"], 2],
    [{ allowMultiple: true, maxPerSlide: 8 }, ["multi_person"], 3],
    [{ allowMultiple: true, maxPerSlide: 2 }, ["multi_person"], 2],
    [{ allowMultiple: true, maxPerSlide: 1 }, ["multi_person"], 1],
    [{ allowMultiple: true, maxPerSlide: 6 }, ["champions_auto"], 3],
    [{ allowMultiple: true, maxPerSlide: 1 }, ["champions_auto"], 1],
    [{ allowMultiple: true, maxPerSlide: 8 }, [], 1],
    [{ allowMultiple: true, maxPerSlide: 8 }, ["single_person", "multi_person"], 3],
  ];
  for (const [r, templates, expected] of cases) {
    assert.equal(sampleHolderCount(r, templates), expected, JSON.stringify([r, templates]));
  }
});

test("SAMPLE-APPLY fills an active mapped role with no holder, and never touches the input", () => {
  const groups = Object.freeze([Object.freeze({ role: Object.freeze(role({ slideMappings: Object.freeze([{ slideId: "slide_x", templateKey: "single_person" }]) })), members: Object.freeze([]) })]);
  const out = applySamplePlaceholders(groups);
  assert.notEqual(out, groups);
  assert.deepEqual(out[0].members.map((m) => `${m.firstName} ${m.lastName}`), ["Sample Holder 1"]);
  assert.equal(out[0].role, groups[0].role);
  assert.equal(groups[0].members.length, 0);
});

test("SAMPLE-APPLY leaves a role with a real active holder as the very same object", () => {
  const groups = [
    { role: role(), members: [real("Real", "Person")] },
    { role: role({ name: "NoStatus" }), members: [{ firstName: "Mem", lastName: "Ber", company: "Co", category: "C", profile: null }] },
  ];
  const out = applySamplePlaceholders(groups);
  assert.equal(out[0], groups[0]);
  assert.equal(out[1], groups[1]);
});

test("SAMPLE-APPLY skips inactive and unmapped roles", () => {
  const groups = [
    { role: role({ isActive: false }), members: [] },
    { role: role({ slideMappings: [] }), members: [] },
    { role: role({ slideMappings: undefined }), members: [] },
  ];
  const out = applySamplePlaceholders(groups);
  groups.forEach((group, index) => assert.equal(out[index], group));
});

test("SAMPLE-APPLY replaces departed-only holders and does not carry them over", () => {
  const departed = real("Gone", "Away", "INACTIVE");
  const out = applySamplePlaceholders([{ role: role(), members: [departed] }]);
  assert.equal(out[0].members.includes(departed), false);
  assert.equal(JSON.stringify(out).includes("Gone"), false);
  assert.equal(JSON.stringify(out).includes("Away"), false);
});

test("SAMPLE-APPLY uses the catalog template when a mapping has none", () => {
  const groups = [{ role: role({ allowMultiple: true, slideMappings: [{ slideId: "slide_06_gold_sponsor", templateKey: null }] }), members: [] }];
  assert.equal(applySamplePlaceholders(groups)[0].members.length, 1);
  const out = applySamplePlaceholders(groups, { lookupCatalogTemplateKey: (id) => (id === "slide_06_gold_sponsor" ? "multi_person" : undefined) });
  assert.equal(out[0].members.length, 3);
});

test("SAMPLE-CORE without the helper an empty role slide is dropped; with it every mapped slide appears", () => {
  const roles = [
    role({ name: "President", slideMappings: [{ slideId: "slide_a", templateKey: "sponsor_card" }, { slideId: "slide_b", templateKey: "sponsor_card" }] }),
    role({ name: "Mentors", allowMultiple: true, slideMappings: [{ slideId: "slide_c", templateKey: "multi_person" }] }),
    role({ name: "Silver", allowMultiple: true, slideMappings: [{ slideId: "slide_d", templateKey: "sponsor_video_sequence" }] }),
    role({ name: "Champions", allowMultiple: true, maxPerSlide: 6, slideMappings: [{ slideId: "slide_e", templateKey: "champions_auto" }] }),
  ];
  const groups = roles.map((r) => ({ role: r, members: [] }));
  assert.deepEqual(Object.keys(run(groups)), []);
  const slides = run(applySamplePlaceholders(groups));
  assert.deepEqual(Object.keys(slides), ["slide_a", "slide_b", "slide_c", "slide_d", "slide_d__2", "slide_e"]);
  assert.deepEqual(slides.slide_c.people.map((p) => p.name), ["Sample Holder 1", "Sample Holder 2", "Sample Holder 3"]);
  assert.equal(slides.slide_a.people[0].name, "Sample Holder 1");
  assert.equal(slides.slide_a.people[0].photo, "");
  // A sponsor sequence shows two name cards and no video card (a fake holder has no video).
  assert.deepEqual([slides.slide_d.__unit, slides.slide_d__2.__unit], ["name", "name"]);
});

test("SAMPLE-CORE a real holder keeps the real slide while an empty role next to it is filled", () => {
  const groups = [
    { role: role({ name: "Has Holder", slideMappings: [{ slideId: "slide_a", templateKey: "single_person" }] }), members: [real("Real", "Person")] },
    { role: role({ name: "Empty", slideMappings: [{ slideId: "slide_b", templateKey: "single_person" }] }), members: [] },
  ];
  const slides = run(applySamplePlaceholders(groups));
  assert.equal(slides.slide_a.people[0].name, "Real Person");
  assert.equal(slides.slide_b.people[0].name, "Sample Holder 1");
});

test("SAMPLE-FILE the sample filename prefix is recognised and a real deck name never matches", () => {
  assert.equal(SAMPLE_FILENAME_PREFIX, "Sample_");
  assert.equal(isSampleDeckFilename("Sample_BNI_Kronos_Meeting_2026-10-28_10-00-00.zip"), true);
  for (const name of ["BNI_Kronos_Meeting_2026-10-28_10-00-00.zip", "BNI_Meeting_2026-10-28_10-00-00.zip", "sample_BNI.zip", " Sample_BNI.zip", "", null, undefined, 42]) {
    assert.equal(isSampleDeckFilename(name), false, String(name));
  }
});

test("SAMPLE-FILE the helper module touches no database and no file system", () => {
  const source = readFileSync(new URL("../../src/lib/ppt/generators/sample-placeholders.mjs", import.meta.url), "utf8");
  const code = source.split("\n").filter((line) => !line.trim().startsWith("//") && !line.trim().startsWith("*") && !line.trim().startsWith("/**")).join("\n");
  assert.doesNotMatch(code, /prisma|@\/lib|node:fs|fetch\(|\.create\(|\.update\(|\.upsert\(|\.delete\(|\.createMany\(|\.updateMany\(|\.deleteMany\(|\$transaction|\$executeRaw|\$queryRaw/);
  const imports = [...code.matchAll(/from\s+"([^"]+)"/g)].map((match) => match[1]);
  assert.deepEqual(imports, ["../designation-slide-count.mjs"]);
});
