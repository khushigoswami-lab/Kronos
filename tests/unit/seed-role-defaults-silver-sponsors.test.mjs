// tests/unit/seed-role-defaults-silver-sponsors.test.mjs
// C17 (2026-05-04): Asserts the 6 new individual Silver Sponsor roles A-F
// exist in DEFAULT_ROLES with correct locked defaults.
// Each role: allowMultiple=false, frequency=WEEKLY, displayMode=ROLE_TITLE,
// maxPerSlide=1, templateKey=sponsor_video_sequence on the mapping.
//
// Run with: npm run test:node

import { test } from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_ROLES } from "../../src/lib/role-defaults.mjs";

function findRole(slug) {
  return DEFAULT_ROLES.find((r) => r.slug === slug);
}

const SILVER_A_F_SLUGS = [
  "silver-sponsor-a",
  "silver-sponsor-b",
  "silver-sponsor-c",
  "silver-sponsor-d",
  "silver-sponsor-e",
  "silver-sponsor-f",
];

for (const slug of SILVER_A_F_SLUGS) {
  const letter = slug.slice(-1); // 'a', 'b', etc.
  const expectedSlideId = `slide_07${letter}_silver_sponsor_${letter}`;
  const expectedName = `Silver Sponsor ${letter.toUpperCase()}`;

  test(`${slug} exists in DEFAULT_ROLES with correct locked defaults`, () => {
    const role = findRole(slug);
    assert.ok(role, `${slug} role must exist in DEFAULT_ROLES`);
    assert.equal(role.name, expectedName, `name must be "${expectedName}"`);
    assert.equal(role.allowMultiple, false, "allowMultiple must be false");
    assert.equal(role.frequency, "WEEKLY", "frequency must be WEEKLY");
    assert.equal(role.displayMode, "ROLE_TITLE", "displayMode must be ROLE_TITLE");
    assert.equal(role.maxPerSlide, 1, "maxPerSlide must be 1");
  });

  test(`${slug} maps to ${expectedSlideId} with templateKey sponsor_video_sequence`, () => {
    const role = findRole(slug);
    assert.ok(role, `${slug} role must exist`);
    assert.equal(role.slideMappings.length, 1, "must have exactly 1 slideMapping");
    const m = role.slideMappings[0];
    assert.equal(m.slideId, expectedSlideId, `slideId must be ${expectedSlideId}`);
    assert.equal(m.displayOrder, 1, "displayOrder must be 1");
    assert.equal(m.templateKey, "sponsor_video_sequence", "templateKey must be sponsor_video_sequence");
  });
}
