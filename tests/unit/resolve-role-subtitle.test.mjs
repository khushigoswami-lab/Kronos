import { test } from "node:test";
import assert from "node:assert/strict";
import { resolveRoleSubtitle } from "../../src/lib/ppt/resolve-role-subtitle.mjs";

test("returns role name when sub-role title is null", () => {
  assert.equal(resolveRoleSubtitle("Membership Committee", null), "Membership Committee");
});

test("returns role name when sub-role title is undefined", () => {
  assert.equal(resolveRoleSubtitle("Membership Committee", undefined), "Membership Committee");
});

test("returns role name when sub-role title is empty string", () => {
  assert.equal(resolveRoleSubtitle("Membership Committee", ""), "Membership Committee");
});

test("returns role name when sub-role title is whitespace-only", () => {
  assert.equal(resolveRoleSubtitle("Membership Committee", "   "), "Membership Committee");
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
