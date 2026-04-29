// Asserts that the SLIDE_CATALOG includes the two new entries:
//   - slide_80c_powerteam_announcement (DESIGNATION, mirrors slide_80 shape;
//     RoleDefinition `powerteam-announcement` already exists in prod and is
//     linked via the migration 20260429_powerteam_announcement_and_blank_template).
//   - slide_99_blank_template (DATA_DRIVEN, blank template — clone source
//     for admins to copy in /slide-manager).
//
// Run with: npm run test:unit -- ppt-slides-powerteam-and-blank

import { test } from "node:test";
import assert from "node:assert/strict";
import { SLIDE_CATALOG, SLIDE_SPEC_MAP } from "../../src/lib/ppt-slides.ts";

test("slide_80c_powerteam_announcement exists in catalog as DESIGNATION", () => {
  const spec = SLIDE_SPEC_MAP.get("slide_80c_powerteam_announcement");
  assert.ok(spec, "slide_80c_powerteam_announcement must exist in SLIDE_CATALOG");
  assert.equal(spec.type, "DESIGNATION");
  assert.equal(spec.section, "Announcements");
  // DESIGNATION slides intentionally omit templateKey — the template comes
  // from RoleSlideMapping.templateKey (set to 'multi_person' by the migration).
  assert.equal(spec.templateKey, undefined);
});

test("slide_80c is positioned between slide_80b and slide_81 in catalog order", () => {
  const ids = SLIDE_CATALOG.map((s) => s.id);
  const idx80b = ids.indexOf("slide_80b_symposium_announcement_slides");
  const idx80c = ids.indexOf("slide_80c_powerteam_announcement");
  const idx81 = ids.indexOf("slide_81_st_announcement");
  assert.ok(idx80b >= 0 && idx80c >= 0 && idx81 >= 0, "all three slides must be present");
  assert.ok(
    idx80b < idx80c && idx80c < idx81,
    `expected ${idx80b} (slide_80b) < ${idx80c} (slide_80c) < ${idx81} (slide_81)`,
  );
});

test("slide_99_blank_template exists in catalog with blank template", () => {
  const spec = SLIDE_SPEC_MAP.get("slide_99_blank_template");
  assert.ok(spec, "slide_99_blank_template must exist in SLIDE_CATALOG");
  assert.equal(spec.type, "DATA_DRIVEN");
  assert.equal(spec.templateKey, "blank");
  assert.equal(spec.section, "Templates");
});

test("slide_99_blank_template is the last entry in the catalog", () => {
  const last = SLIDE_CATALOG[SLIDE_CATALOG.length - 1];
  assert.equal(
    last.id,
    "slide_99_blank_template",
    "blank template must be appended at the end so it doesn't disrupt deck ordering",
  );
});
