// tests/unit/seed-role-defaults-leadership.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_ROLES } from "../../src/lib/role-defaults.mjs";

test("Vice President role uses MEMBER_NAME displayMode (C11)", () => {
  const role = DEFAULT_ROLES.find((r) => r.slug === "vice-president");
  assert.ok(role, "vice-president role must exist");
  assert.equal(role.displayMode, "MEMBER_NAME");
});

test("Secretary/Treasurer role uses MEMBER_NAME displayMode (C11)", () => {
  const role = DEFAULT_ROLES.find((r) => r.slug === "secretary-treasurer");
  assert.ok(role, "secretary-treasurer role must exist");
  assert.equal(role.displayMode, "MEMBER_NAME");
});
