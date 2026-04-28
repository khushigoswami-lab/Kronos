// Asserts the seedRoleDefaults DEFAULT_ROLES list includes the three new
// Silver Sponsor roles introduced by C13:
//   - Silver Sponsor 1 → slide_07_silver_sponsors
//   - Silver Sponsor 2 → slide_49_silver_sponsor_announce
//   - Silver Sponsor 3 → slide_49b_silver_sponsor_video
// All three: TENURE, ROLE_TITLE, maxPerSlide=2, allowMultiple=true,
// templateKey=sponsor_video_sequence on the mapping.
//
// Run with: npm run test:node

import { test } from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_ROLES } from "../../src/lib/role-defaults.mjs";
import { SLIDE_SPEC_MAP } from "../../src/lib/ppt-slides.ts";

function findRole(slug) {
  return DEFAULT_ROLES.find((r) => r.slug === slug);
}

const SILVER_SPONSOR_ROLES = [
  {
    slug: "silver-sponsor-1",
    name: "Silver Sponsor 1",
    slideId: "slide_07_silver_sponsors",
  },
  {
    slug: "silver-sponsor-2",
    name: "Silver Sponsor 2",
    slideId: "slide_49_silver_sponsor_announce",
  },
  {
    slug: "silver-sponsor-3",
    name: "Silver Sponsor 3",
    slideId: "slide_49b_silver_sponsor_video",
  },
];

for (const expected of SILVER_SPONSOR_ROLES) {
  test(`${expected.slug} role exists with locked defaults`, () => {
    const role = findRole(expected.slug);
    assert.ok(role, `${expected.slug} role must exist in DEFAULT_ROLES`);
    assert.equal(role.name, expected.name);
    assert.equal(role.allowMultiple, true);
    assert.equal(role.frequency, "TENURE");
    assert.equal(role.displayMode, "ROLE_TITLE");
    assert.equal(role.maxPerSlide, 2);
  });

  test(`${expected.slug} maps to ${expected.slideId} with templateKey sponsor_video_sequence`, () => {
    const role = findRole(expected.slug);
    assert.ok(role);
    assert.equal(role.slideMappings.length, 1);
    const m = role.slideMappings[0];
    assert.equal(m.slideId, expected.slideId);
    assert.equal(m.displayOrder, 1);
    assert.equal(m.templateKey, "sponsor_video_sequence");
  });
}

test("legacy plural 'silver-sponsors' slug is NOT seeded (replaced by the three split roles)", () => {
  assert.equal(findRole("silver-sponsors"), undefined);
});

test("slide_07 / slide_49 / slide_49b are DESIGNATION in catalog after split", () => {
  for (const id of [
    "slide_07_silver_sponsors",
    "slide_49_silver_sponsor_announce",
    "slide_49b_silver_sponsor_video",
  ]) {
    const spec = SLIDE_SPEC_MAP.get(id);
    assert.ok(spec, `${id} missing from catalog`);
    assert.equal(spec.type, "DESIGNATION", `${id} should be DESIGNATION (auto-split-by-order)`);
    // DESIGNATION slides intentionally have no catalog templateKey — the
    // template comes from RoleSlideMapping.templateKey at runtime.
    assert.equal(spec.templateKey, undefined, `${id} should NOT have a catalog templateKey`);
  }
});

test("slide labels reflect the three-position numbering", () => {
  assert.equal(SLIDE_SPEC_MAP.get("slide_07_silver_sponsors").label, "Silver Sponsor 1");
  assert.equal(SLIDE_SPEC_MAP.get("slide_49_silver_sponsor_announce").label, "Silver Sponsor 2");
  assert.equal(SLIDE_SPEC_MAP.get("slide_49b_silver_sponsor_video").label, "Silver Sponsor 3");
});
