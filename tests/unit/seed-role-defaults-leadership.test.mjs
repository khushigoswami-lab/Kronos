// tests/unit/seed-role-defaults-leadership.test.mjs
//
// C11 (2026-05-03): VP displayMode was set to MEMBER_NAME.
// C23 (2026-05-05): VP displayMode changed to ROLE_TITLE with sponsor_card
// template so the slide renders "Vice President" subtitle in BLACK top-right.
import { test } from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_ROLES } from "../../src/lib/role-defaults.mjs";

test("Vice President role uses ROLE_TITLE displayMode (C23 supersedes C11)", () => {
  const role = DEFAULT_ROLES.find((r) => r.slug === "vice-president");
  assert.ok(role, "vice-president role must exist");
  assert.equal(role.displayMode, "ROLE_TITLE");
});

test("Secretary/Treasurer role uses MEMBER_NAME displayMode (C11)", () => {
  const role = DEFAULT_ROLES.find((r) => r.slug === "secretary-treasurer");
  assert.ok(role, "secretary-treasurer role must exist");
  assert.equal(role.displayMode, "MEMBER_NAME");
});
