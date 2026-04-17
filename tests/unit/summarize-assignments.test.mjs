import { test } from "node:test";
import assert from "node:assert/strict";
import { summarizeAssignments } from "../../src/lib/designations/summarize-assignments.mjs";

const a = (memberId) => ({ memberId });

test("all unique members: total equals uniqueMembers", () => {
  const out = summarizeAssignments([a("m1"), a("m2"), a("m3")]);
  assert.deepEqual(out, { total: 3, uniqueMembers: 3, hasDuplicates: false });
});

test("one duplicate: uniqueMembers is lower than total", () => {
  const out = summarizeAssignments([a("m1"), a("m2"), a("m1")]);
  assert.deepEqual(out, { total: 3, uniqueMembers: 2, hasDuplicates: true });
});

test("empty list: zeros and no duplicates", () => {
  const out = summarizeAssignments([]);
  assert.deepEqual(out, { total: 0, uniqueMembers: 0, hasDuplicates: false });
});

test("single assignment: one unique member, no duplicates", () => {
  const out = summarizeAssignments([a("m1")]);
  assert.deepEqual(out, { total: 1, uniqueMembers: 1, hasDuplicates: false });
});

test("all the same member: total is many, uniqueMembers is 1", () => {
  const out = summarizeAssignments([a("m1"), a("m1"), a("m1")]);
  assert.deepEqual(out, { total: 3, uniqueMembers: 1, hasDuplicates: true });
});
