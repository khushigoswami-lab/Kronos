import { test } from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_ROLES,
  missingDefaultRoles,
  selectDefaultRolesForSignup,
} from "../../src/lib/role-defaults.mjs";

const REQUIRED_SLUGS = [
  "education-coordinator",
  "attendance-coordinator",
  "showrunner",
];

test("catalog includes Education Coordinator, Attendance Coordinator, and Showrunner", () => {
  for (const slug of REQUIRED_SLUGS) {
    const role = DEFAULT_ROLES.find((r) => r.slug === slug);
    assert.ok(role, `${slug} must exist in DEFAULT_ROLES`);
    assert.equal(role.frequency, "TENURE");
    assert.equal(role.allowMultiple, false);
  }
});

test("required LT roles sit in order with Showrunner at position 4", () => {
  const slugs = DEFAULT_ROLES.map((r) => r.slug);
  assert.deepEqual(slugs.slice(0, 5), [
    "president",
    "vice-president",
    "secretary-treasurer",
    "showrunner",
    "lvh",
  ]);
  assert.ok(slugs.includes("education-coordinator"));
  assert.ok(slugs.includes("attendance-coordinator"));
});

test("skip LT signup still seeds no roles after the catalog expansion", () => {
  const roles = selectDefaultRolesForSignup({ skipLtSetup: true, ltRoleCount: 99 });
  assert.deepEqual(roles, []);
});

test("missingDefaultRoles returns only slugs the chapter does not already have", () => {
  const missing = missingDefaultRoles(["president", "showrunner"]);
  assert.equal(missing.some((r) => r.slug === "president"), false);
  assert.equal(missing.some((r) => r.slug === "showrunner"), false);
  assert.ok(missing.some((r) => r.slug === "education-coordinator"));
  assert.ok(missing.some((r) => r.slug === "attendance-coordinator"));
});
