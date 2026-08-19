import { test } from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_ROLES,
  selectDefaultRolesForSignup,
} from "../../src/lib/role-defaults.mjs";

test("skipLtSetup true returns no roles regardless of count", () => {
  const roles = selectDefaultRolesForSignup({ skipLtSetup: true, ltRoleCount: 5 });
  assert.deepEqual(roles, []);
});

test("skipLtSetup false with count 0 returns no roles", () => {
  const roles = selectDefaultRolesForSignup({ skipLtSetup: false, ltRoleCount: 0 });
  assert.deepEqual(roles, []);
});

test("skipLtSetup false with count 3 returns first three catalog roles in order", () => {
  const roles = selectDefaultRolesForSignup({ skipLtSetup: false, ltRoleCount: 3 });
  assert.deepEqual(
    roles.map((r) => r.slug),
    ["president", "vice-president", "secretary-treasurer"],
  );
});

test("count 5 includes lvh and visitor-host as fourth and fifth roles", () => {
  const roles = selectDefaultRolesForSignup({ skipLtSetup: false, ltRoleCount: 5 });
  assert.deepEqual(
    roles.map((r) => r.slug),
    ["president", "vice-president", "secretary-treasurer", "lvh", "visitor-host"],
  );
});

test("oversize count returns the full DEFAULT_ROLES catalog", () => {
  const roles = selectDefaultRolesForSignup({
    skipLtSetup: false,
    ltRoleCount: DEFAULT_ROLES.length + 10,
  });
  assert.equal(roles.length, DEFAULT_ROLES.length);
  assert.deepEqual(roles, DEFAULT_ROLES);
});
