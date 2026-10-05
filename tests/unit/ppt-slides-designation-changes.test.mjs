// Asserts SLIDE_CATALOG reflects C8 (Event Announcement → DESIGNATION) and
// C9 (two new DESIGNATION slides for Announcement + Go Green Announcement,
// positioned between slide_63b_launchpad_presentation and slide_64_president_announcement_10).
//
// Run with: npm run test:node

import { test } from "node:test";
import assert from "node:assert/strict";
import { SLIDE_CATALOG, SLIDE_SPEC_MAP, SLIDE_TEMPLATE_MAP, CANONICAL_DESIGNATION_TEMPLATES } from "../../src/lib/ppt-slides.ts";

test("slide_78_event_announcement is DESIGNATION with no templateKey", () => {
  const spec = SLIDE_SPEC_MAP.get("slide_78_event_announcement");
  assert.ok(spec, "slide_78_event_announcement must exist in catalog");
  assert.equal(spec.type, "DESIGNATION");
  assert.equal(spec.section, "Announcements");
  assert.equal(
    spec.templateKey,
    undefined,
    "DESIGNATION slides must have no templateKey on the catalog (it lives on RoleSlideMapping)",
  );
});

test("slide_63c_announcement exists as DESIGNATION in Announcements section", () => {
  const spec = SLIDE_SPEC_MAP.get("slide_63c_announcement");
  assert.ok(spec, "slide_63c_announcement must exist in catalog");
  assert.equal(spec.type, "DESIGNATION");
  assert.equal(spec.section, "Announcements");
  assert.equal(spec.label, "Announcement");
  assert.equal(spec.templateKey, undefined);
});

test("slide_63d_go_green_announcement exists as DESIGNATION in Announcements section", () => {
  const spec = SLIDE_SPEC_MAP.get("slide_63d_go_green_announcement");
  assert.ok(spec, "slide_63d_go_green_announcement must exist in catalog");
  assert.equal(spec.type, "DESIGNATION");
  assert.equal(spec.section, "Announcements");
  assert.equal(spec.label, "Go Green Announcement");
  assert.equal(spec.templateKey, undefined);
});

test("slide_63c and slide_63d positioned between slide_63b and slide_64", () => {
  const ids = SLIDE_CATALOG.map((s) => s.id);
  const idx63b = ids.indexOf("slide_63b_launchpad_presentation");
  const idx63c = ids.indexOf("slide_63c_announcement");
  const idx63d = ids.indexOf("slide_63d_go_green_announcement");
  const idx64 = ids.indexOf("slide_64_president_announcement_10");
  assert.ok(
    idx63b >= 0 && idx63c >= 0 && idx63d >= 0 && idx64 >= 0,
    "all four anchor slides must exist",
  );
  assert.ok(
    idx63b < idx63c && idx63c < idx63d && idx63d < idx64,
    `expected order ${idx63b} (63b) < ${idx63c} (63c) < ${idx63d} (63d) < ${idx64} (64)`,
  );
});

for (const [slideId, template] of [
  ["slide_67_vp_announcement", "single_person"],
  ["slide_21c_one_plus", "multi_person"],
]) {
  test(`${slideId} is a role-linked DESIGNATION slide with canonical ${template} template`, () => {
    const spec = SLIDE_SPEC_MAP.get(slideId);
    assert.ok(spec, `${slideId} must exist in catalog`);
    assert.equal(spec.type, "DESIGNATION");
    assert.equal(spec.templateKey, undefined);
    assert.equal(CANONICAL_DESIGNATION_TEMPLATES[slideId], template);
    assert.equal(SLIDE_TEMPLATE_MAP[slideId], template);
  });
}
