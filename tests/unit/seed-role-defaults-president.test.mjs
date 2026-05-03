// Asserts the President role uses MEMBER_NAME displayMode (no role title,
// no business info under each member). C1: per-member subtitle is blank;
// only the slide title (e.g. "President Announcement 1") appears, plus
// each member's name + photo.
//
// Run with: npm run test:node

import { test } from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_ROLES } from "../../src/lib/role-defaults.mjs";

function findRole(slug) {
  return DEFAULT_ROLES.find((r) => r.slug === slug);
}

test("President role uses MEMBER_NAME displayMode (C1)", () => {
  const role = findRole("president");
  assert.ok(role, "president role must exist in DEFAULT_ROLES");
  assert.equal(role.displayMode, "MEMBER_NAME");
});

test("President role still maps to all 13 President Announcement slides", () => {
  const role = findRole("president");
  assert.ok(role);
  assert.equal(role.slideMappings.length, 13);
  // Spot-check first and last to ensure the full list survived
  assert.equal(role.slideMappings[0].slideId, "slide_04_president_announcement_1");
  assert.equal(role.slideMappings[12].slideId, "slide_91_president_announcement_13");
});
