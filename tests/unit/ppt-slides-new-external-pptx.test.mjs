// Asserts that the SLIDE_CATALOG includes the two new external_pptx slides
// added by C4 + C5 (Networking Education Slides + Symposium Announcement
// Slides). These slides flank the existing slide_35_networking_education and
// slide_80_symposium_announcement entries respectively.
//
// Run with: npm run test:unit -- ppt-slides-new-external-pptx
//
// The 3 sponsor-video catalog entries (slide_05b/40/49b) already existed
// before these tasks; this test focuses only on the two NEW catalog rows.

import { test } from "node:test";
import assert from "node:assert/strict";
import { SLIDE_CATALOG, SLIDE_SPEC_MAP } from "../../src/lib/ppt-slides.ts";

test("slide_35b_networking_education_slides exists in catalog with external_pptx template", () => {
  const spec = SLIDE_SPEC_MAP.get("slide_35b_networking_education_slides");
  assert.ok(spec, "slide_35b_networking_education_slides must exist in SLIDE_CATALOG");
  assert.equal(spec.type, "DATA_DRIVEN");
  assert.equal(spec.templateKey, "external_pptx");
  assert.equal(spec.section, "Stats & Education");
});

test("slide_80b_symposium_announcement_slides exists in catalog with external_pptx template", () => {
  const spec = SLIDE_SPEC_MAP.get("slide_80b_symposium_announcement_slides");
  assert.ok(spec, "slide_80b_symposium_announcement_slides must exist in SLIDE_CATALOG");
  assert.equal(spec.type, "DATA_DRIVEN");
  assert.equal(spec.templateKey, "external_pptx");
  assert.equal(spec.section, "Announcements");
});

test("slide_35b is positioned between slide_35 and slide_36 in catalog order", () => {
  const ids = SLIDE_CATALOG.map((s) => s.id);
  const idx35 = ids.indexOf("slide_35_networking_education");
  const idx35b = ids.indexOf("slide_35b_networking_education_slides");
  const idx36 = ids.indexOf("slide_36_president_announcement_6");
  assert.ok(idx35 >= 0 && idx35b >= 0 && idx36 >= 0, "all three slides must be present");
  assert.ok(
    idx35 < idx35b && idx35b < idx36,
    `expected ${idx35} (slide_35) < ${idx35b} (slide_35b) < ${idx36} (slide_36)`,
  );
});

test("slide_80b is positioned between slide_80 and slide_81 in catalog order", () => {
  const ids = SLIDE_CATALOG.map((s) => s.id);
  const idx80 = ids.indexOf("slide_80_symposium_announcement");
  const idx80b = ids.indexOf("slide_80b_symposium_announcement_slides");
  const idx81 = ids.indexOf("slide_81_st_announcement");
  assert.ok(idx80 >= 0 && idx80b >= 0 && idx81 >= 0, "all three slides must be present");
  assert.ok(
    idx80 < idx80b && idx80b < idx81,
    `expected ${idx80} (slide_80) < ${idx80b} (slide_80b) < ${idx81} (slide_81)`,
  );
});
