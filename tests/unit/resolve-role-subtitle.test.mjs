import { test } from "node:test";
import assert from "node:assert/strict";
import { resolveRoleSubtitle } from "../../src/lib/ppt/resolve-role-subtitle.mjs";

// C5 (2026-05-03): blank/whitespace/null/undefined subRoleTitle now returns
// "" — no fallback to roleName. Roles like Visitor Host Team / Mentor want
// each member card to show only the member's name + photo when no sub-role
// title is set on the assignment.

test("returns empty string when sub-role title is null (C5: no role-name fallback)", () => {
  assert.equal(resolveRoleSubtitle("Membership Committee", null), "");
});

test("returns empty string when sub-role title is undefined (C5: no role-name fallback)", () => {
  assert.equal(resolveRoleSubtitle("Membership Committee", undefined), "");
});

test("returns empty string when sub-role title is empty (C5: no role-name fallback)", () => {
  assert.equal(resolveRoleSubtitle("Membership Committee", ""), "");
});

test("returns empty string when sub-role title is whitespace-only (C5: no role-name fallback)", () => {
  assert.equal(resolveRoleSubtitle("Membership Committee", "   "), "");
});

test("returns trimmed sub-role title when present", () => {
  assert.equal(
    resolveRoleSubtitle("Membership Committee", "Go Green Coordinator"),
    "Go Green Coordinator",
  );
});

test("trims surrounding whitespace from sub-role title", () => {
  assert.equal(
    resolveRoleSubtitle("Membership Committee", "  Lead  "),
    "Lead",
  );
});
