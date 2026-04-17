import { test } from "node:test";
import assert from "node:assert/strict";
import { findDuplicateAssignments } from "../../src/lib/designations/find-duplicate-assignments.mjs";

const a = (clientId, roleDefinitionId, memberId, title = null) => ({
  clientId,
  roleDefinitionId,
  memberId,
  title,
});

test("no duplicates in a fully unique list", () => {
  const out = findDuplicateAssignments([
    a("c1", "r1", "m1", "Lead"),
    a("c2", "r1", "m2", "Support"),
  ]);
  assert.deepEqual(out, new Set());
});

test("two null titles for same (role, member) are duplicates", () => {
  const out = findDuplicateAssignments([
    a("c1", "r1", "m1", null),
    a("c2", "r1", "m1", null),
  ]);
  assert.deepEqual(out, new Set(["c1", "c2"]));
});

test("two empty-string titles for same (role, member) are duplicates (normalized)", () => {
  const out = findDuplicateAssignments([
    a("c1", "r1", "m1", ""),
    a("c2", "r1", "m1", "   "),
  ]);
  assert.deepEqual(out, new Set(["c1", "c2"]));
});

test("same title on same (role, member), case-insensitive trim, are duplicates", () => {
  const out = findDuplicateAssignments([
    a("c1", "r1", "m1", "Go Green Coordinator"),
    a("c2", "r1", "m1", "go green coordinator  "),
  ]);
  assert.deepEqual(out, new Set(["c1", "c2"]));
});

test("distinct titles on same (role, member) are NOT duplicates", () => {
  const out = findDuplicateAssignments([
    a("c1", "r1", "m1", "Go Green"),
    a("c2", "r1", "m1", "Financial"),
  ]);
  assert.deepEqual(out, new Set());
});

test("same member in different roles is NOT a duplicate", () => {
  const out = findDuplicateAssignments([
    a("c1", "r1", "m1", null),
    a("c2", "r2", "m1", null),
  ]);
  assert.deepEqual(out, new Set());
});

test("three collisions in the same bucket flag all three", () => {
  const out = findDuplicateAssignments([
    a("c1", "r1", "m1", null),
    a("c2", "r1", "m1", ""),
    a("c3", "r1", "m1", "   "),
    a("c4", "r1", "m1", "unique"),
  ]);
  assert.deepEqual(out, new Set(["c1", "c2", "c3"]));
});

test("empty input returns empty set", () => {
  assert.deepEqual(findDuplicateAssignments([]), new Set());
});

test("multi-assignment group: empty-title row flagged even when sibling has a distinct title", () => {
  // User added the same member twice; only one row has a title. The blank row
  // is still confusing ('which hat is this?') and must be labelled.
  const out = findDuplicateAssignments([
    a("c1", "r1", "m1", null),
    a("c2", "r1", "m1", "Lead"),
  ]);
  assert.deepEqual(out, new Set(["c1"]));
});

test("multi-assignment group: flags all empties but leaves the filled one alone", () => {
  const out = findDuplicateAssignments([
    a("c1", "r1", "m1", null),
    a("c2", "r1", "m1", ""),
    a("c3", "r1", "m1", "Lead"),
  ]);
  assert.deepEqual(out, new Set(["c1", "c2"]));
});

test("multi-assignment group: empty + duplicate-title pair flags empty AND both duplicates", () => {
  const out = findDuplicateAssignments([
    a("c1", "r1", "m1", null),
    a("c2", "r1", "m1", "Lead"),
    a("c3", "r1", "m1", "lead"),
  ]);
  assert.deepEqual(out, new Set(["c1", "c2", "c3"]));
});
