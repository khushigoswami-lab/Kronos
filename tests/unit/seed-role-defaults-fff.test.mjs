import { test } from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_ROLES } from "../../src/lib/role-defaults.mjs";

test("fastest-finger-first exists in DEFAULT_ROLES with correct fields", () => {
  const role = DEFAULT_ROLES.find(r => r.slug === "fastest-finger-first");
  assert.ok(role, "fastest-finger-first role should exist in DEFAULT_ROLES");
  assert.equal(role.displayMode, "MEMBER_NAME");
  assert.equal(role.allowMultiple, true);
  assert.equal(role.frequency, "WEEKLY");
  assert.equal(role.maxPerSlide, 1);
  assert.equal(role.templateKey, "single_person");
  assert.equal(role.slideMappings[0].slideId, "slide_60a_fastest_finger_first");
});
