import { test } from "node:test";
import assert from "node:assert/strict";
import { countAssignmentChanges } from "../../src/lib/designations/count-assignment-changes.mjs";

// The sticky save bar shows "N unsaved change(s)". `countAssignmentChanges`
// diffs the current working set against the server-loaded baseline and counts
// the number of role rows that differ. It treats three mutations as a single
// change each: add (present in current, not in baseline), remove (present in
// baseline, not in current), or title-change (same role+member, different
// normalized title).
//
// Identity is the triple `(roleDefinitionId, memberId, normalizedTitle)` since
// that matches the DB uniqueness rule — i.e. editing the sub-role title of an
// existing row is a change, but re-ordering the in-memory list is not.

const mk = (roleDefinitionId, memberId, title = null) => ({
  roleDefinitionId,
  memberId,
  title,
});

test("no changes when both baseline and current are empty", () => {
  // Edge case: a chapter that starts with zero designations and the user
  // hasn't touched anything yet. The sticky save bar should never appear,
  // so the count must be 0.
  assert.equal(countAssignmentChanges([], []), 0);
});

test("no changes when baseline and current are identical", () => {
  const base = [mk("r1", "m1", "Lead"), mk("r2", "m2", null)];
  const curr = [mk("r1", "m1", "Lead"), mk("r2", "m2", null)];
  assert.equal(countAssignmentChanges(base, curr), 0);
});

test("no changes when only order differs", () => {
  const base = [mk("r1", "m1"), mk("r2", "m2")];
  const curr = [mk("r2", "m2"), mk("r1", "m1")];
  assert.equal(countAssignmentChanges(base, curr), 0);
});

test("one added row counts as one change", () => {
  const base = [mk("r1", "m1")];
  const curr = [mk("r1", "m1"), mk("r2", "m2")];
  assert.equal(countAssignmentChanges(base, curr), 1);
});

test("one removed row counts as one change", () => {
  const base = [mk("r1", "m1"), mk("r2", "m2")];
  const curr = [mk("r1", "m1")];
  assert.equal(countAssignmentChanges(base, curr), 1);
});

test("a changed title counts as one change", () => {
  const base = [mk("r1", "m1", "Lead")];
  const curr = [mk("r1", "m1", "Chair")];
  assert.equal(countAssignmentChanges(base, curr), 1);
});

test("titles are compared case-insensitively with trim", () => {
  const base = [mk("r1", "m1", "Lead")];
  const curr = [mk("r1", "m1", "  lead  ")];
  assert.equal(countAssignmentChanges(base, curr), 0);
});

test("null and empty-string titles are treated as equivalent", () => {
  const base = [mk("r1", "m1", null)];
  const curr = [mk("r1", "m1", "")];
  assert.equal(countAssignmentChanges(base, curr), 0);
});

test("empty baseline + adds equals the size of current", () => {
  const base = [];
  const curr = [mk("r1", "m1"), mk("r2", "m2"), mk("r3", "m3")];
  assert.equal(countAssignmentChanges(base, curr), 3);
});

test("empty current + removes equals the size of baseline", () => {
  const base = [mk("r1", "m1"), mk("r2", "m2")];
  const curr = [];
  assert.equal(countAssignmentChanges(base, curr), 2);
});

test("mix of add + remove + retitle", () => {
  const base = [
    mk("r1", "m1", "Lead"),
    mk("r2", "m2", null),
    mk("r3", "m3", "Support"),
  ];
  const curr = [
    mk("r1", "m1", "Chair"), //   retitle -> +1
    mk("r3", "m3", "Support"), // unchanged
    mk("r4", "m4", null), //      add -> +1
    // r2/m2 removed ->           +1
  ];
  assert.equal(countAssignmentChanges(base, curr), 3);
});

test("multi-assignment: adding second row for same member is one change", () => {
  const base = [mk("r1", "m1", "Lead")];
  const curr = [mk("r1", "m1", "Lead"), mk("r1", "m1", "Co-Lead")];
  assert.equal(countAssignmentChanges(base, curr), 1);
});

test("multi-assignment: removing one of two rows for same member is one change", () => {
  const base = [mk("r1", "m1", "Lead"), mk("r1", "m1", "Co-Lead")];
  const curr = [mk("r1", "m1", "Lead")];
  assert.equal(countAssignmentChanges(base, curr), 1);
});
