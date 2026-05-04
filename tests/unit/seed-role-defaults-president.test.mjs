// Asserts the President role configuration.
//
// C1 (2026-05-03): displayMode was flipped ROLE_TITLE → MEMBER_NAME.
// C22 (2026-05-05): displayMode flipped back to ROLE_TITLE with sponsor_card
// template so the slide renders the bottom-weighted layout: photo left, role
// subtitle ("President") in BLACK top-right, name in RED bottom-right.
//
// Run with: npm run test:node

import { test } from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_ROLES } from "../../src/lib/role-defaults.mjs";

function findRole(slug) {
  return DEFAULT_ROLES.find((r) => r.slug === slug);
}

test("President role uses ROLE_TITLE displayMode (C22 supersedes C1)", () => {
  const role = findRole("president");
  assert.ok(role, "president role must exist in DEFAULT_ROLES");
  assert.equal(role.displayMode, "ROLE_TITLE");
});

test("President role still maps to all 13 President Announcement slides", () => {
  const role = findRole("president");
  assert.ok(role);
  assert.equal(role.slideMappings.length, 13);
  // Spot-check first and last to ensure the full list survived
  assert.equal(role.slideMappings[0].slideId, "slide_04_president_announcement_1");
  assert.equal(role.slideMappings[12].slideId, "slide_91_president_announcement_13");
});
