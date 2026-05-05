// tests/unit/r6-vh-mc-defaults.test.mjs
//
// Round 6 C30+C31 (2026-05-05): Visitor Host Lead (LVH) and Mentor Coordinator
// switch to sponsor_card template (photo left, subtitle BLACK top-right, red
// dash, member name RED bottom-right). The displayMode policy:
//   - lvh: COMPANY_INFO (subtitle = company name, like Title Sponsor)
//   - mentor-coordinator: ROLE_TITLE (subtitle = "Mentor Coordinator")
//
// Verifies the in-app DEFAULT_ROLES seed data carries templateKey: 'sponsor_card'
// on the first slideMapping for both slugs. The matching DB migration lives at
// prisma/migrations/20260507a_visitor_host_mentor_coordinator_sponsor_card/.
import { test } from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_ROLES } from "../../src/lib/role-defaults.mjs";

test("LVH (lvh) slideMapping has templateKey=sponsor_card (C30)", () => {
  const role = DEFAULT_ROLES.find((r) => r.slug === "lvh");
  assert.ok(role, "lvh role must exist in DEFAULT_ROLES");
  assert.ok(Array.isArray(role.slideMappings) && role.slideMappings.length > 0, "lvh must have at least one slideMapping");
  assert.equal(role.slideMappings[0].slideId, "slide_14_visitor_host_lead");
  assert.equal(role.slideMappings[0].templateKey, "sponsor_card");
});

test("Mentor Coordinator slideMapping has templateKey=sponsor_card (C31)", () => {
  const role = DEFAULT_ROLES.find((r) => r.slug === "mentor-coordinator");
  assert.ok(role, "mentor-coordinator role must exist in DEFAULT_ROLES");
  assert.ok(Array.isArray(role.slideMappings) && role.slideMappings.length > 0, "mentor-coordinator must have at least one slideMapping");
  assert.equal(role.slideMappings[0].slideId, "slide_22_mentor_coordinator");
  assert.equal(role.slideMappings[0].templateKey, "sponsor_card");
});

test("regression: President role still uses sponsor_card on its first mapping (C22 intact)", () => {
  const role = DEFAULT_ROLES.find((r) => r.slug === "president");
  assert.ok(role, "president role must exist in DEFAULT_ROLES");
  assert.equal(role.slideMappings[0].templateKey, "sponsor_card");
});
