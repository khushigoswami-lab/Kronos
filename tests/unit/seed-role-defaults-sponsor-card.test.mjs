// tests/unit/seed-role-defaults-sponsor-card.test.mjs
//
// C22+C23+C24 (2026-05-05) — sponsor_card template for roles that appear
// individually (one member per slide) with the bottom-weighted photo layout.
//
// Roles in role-defaults.mjs that this change affects:
//   - president        → templateKey="sponsor_card", displayMode="ROLE_TITLE"
//   - vice-president   → templateKey="sponsor_card", displayMode="ROLE_TITLE"
//
// (title-sponsor, leadership-team, leadership-team-st, networking-education
//  exist only as DB rows inserted via migrations; they are not in role-defaults.mjs.)
//
// Run with: npm run test:unit

import { test } from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_ROLES } from "../../src/lib/role-defaults.mjs";

function findRole(slug) {
  return DEFAULT_ROLES.find((r) => r.slug === slug);
}

// ── president ────────────────────────────────────────────────────────

test("president role has templateKey sponsor_card in all slideMappings (C22)", () => {
  const role = findRole("president");
  assert.ok(role, "president role must exist in DEFAULT_ROLES");
  assert.equal(role.slideMappings.length, 13, "president must have 13 slide mappings");
  for (const m of role.slideMappings) {
    assert.equal(
      m.templateKey,
      "sponsor_card",
      `president slideMapping ${m.slideId} must have templateKey "sponsor_card"`
    );
  }
});

test("president role has displayMode ROLE_TITLE (C22)", () => {
  const role = findRole("president");
  assert.ok(role, "president role must exist");
  assert.equal(role.displayMode, "ROLE_TITLE");
});

// ── vice-president ───────────────────────────────────────────────────

test("vice-president role has templateKey sponsor_card in slideMappings (C23)", () => {
  const role = findRole("vice-president");
  assert.ok(role, "vice-president role must exist in DEFAULT_ROLES");
  assert.equal(role.slideMappings.length, 1);
  assert.equal(role.slideMappings[0].templateKey, "sponsor_card");
});

test("vice-president role has displayMode ROLE_TITLE (C23)", () => {
  const role = findRole("vice-president");
  assert.ok(role, "vice-president role must exist");
  assert.equal(role.displayMode, "ROLE_TITLE");
});
