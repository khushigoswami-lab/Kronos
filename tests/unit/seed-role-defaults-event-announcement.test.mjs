// Asserts the seedRoleDefaults DEFAULT_ROLES list includes the three new
// DESIGNATION roles introduced by C8 + C9:
//   - Event Announcement (C8: was DATA_DRIVEN, now DESIGNATION)
//   - Announcement (C9: new)
//   - Go Green Announcement (C9: new)
// All three share frequency=WEEKLY, displayMode=MEMBER_NAME, maxPerSlide=8,
// allowMultiple=true. Each role's slideMappings must point to the right
// slide id with templateKey "multi_person".
//
// Run with: npm run test:node

import { test } from "node:test";
import assert from "node:assert/strict";
// DEFAULT_ROLES lives in a pure .mjs data module so this test runs under
// `node --test` without pulling in @prisma/client. The TS seeder
// (src/lib/seedRoleDefaults.ts) imports from the same source of truth.
import { DEFAULT_ROLES } from "../../src/lib/role-defaults.mjs";

function findRole(slug) {
  return DEFAULT_ROLES.find((r) => r.slug === slug);
}

test("Event Announcement role exists with locked defaults", () => {
  const role = findRole("event-announcement");
  assert.ok(role, "event-announcement role must exist in DEFAULT_ROLES");
  assert.equal(role.name, "Event Announcement");
  assert.equal(role.allowMultiple, true);
  assert.equal(role.frequency, "WEEKLY");
  assert.equal(role.displayMode, "MEMBER_NAME");
  assert.equal(role.maxPerSlide, 8);
});

test("Event Announcement role maps to slide_78_event_announcement with templateKey multi_person", () => {
  const role = findRole("event-announcement");
  assert.ok(role);
  assert.equal(role.slideMappings.length, 1);
  const mapping = role.slideMappings[0];
  assert.equal(mapping.slideId, "slide_78_event_announcement");
  assert.equal(mapping.displayOrder, 1);
  assert.equal(mapping.templateKey, "multi_person");
});

test("Announcement role exists with locked defaults", () => {
  const role = findRole("announcement");
  assert.ok(role, "announcement role must exist in DEFAULT_ROLES");
  assert.equal(role.name, "Announcement");
  assert.equal(role.allowMultiple, true);
  assert.equal(role.frequency, "WEEKLY");
  assert.equal(role.displayMode, "MEMBER_NAME");
  assert.equal(role.maxPerSlide, 8);
});

test("Announcement role maps to slide_63c_announcement with templateKey multi_person", () => {
  const role = findRole("announcement");
  assert.ok(role);
  assert.equal(role.slideMappings.length, 1);
  const mapping = role.slideMappings[0];
  assert.equal(mapping.slideId, "slide_63c_announcement");
  assert.equal(mapping.displayOrder, 1);
  assert.equal(mapping.templateKey, "multi_person");
});

test("Go Green Announcement role exists with locked defaults", () => {
  const role = findRole("go-green-announcement");
  assert.ok(role, "go-green-announcement role must exist in DEFAULT_ROLES");
  assert.equal(role.name, "Go Green Announcement");
  assert.equal(role.allowMultiple, true);
  assert.equal(role.frequency, "WEEKLY");
  assert.equal(role.displayMode, "MEMBER_NAME");
  assert.equal(role.maxPerSlide, 8);
});

test("Go Green Announcement role maps to slide_63d_go_green_announcement with templateKey multi_person", () => {
  const role = findRole("go-green-announcement");
  assert.ok(role);
  assert.equal(role.slideMappings.length, 1);
  const mapping = role.slideMappings[0];
  assert.equal(mapping.slideId, "slide_63d_go_green_announcement");
  assert.equal(mapping.displayOrder, 1);
  assert.equal(mapping.templateKey, "multi_person");
});
