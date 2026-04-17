import { test } from "node:test";
import assert from "node:assert/strict";
import { filterConsecutiveGreenMembers } from "../../src/lib/ppt/rules/consecutive-green-members.mjs";

const row = (memberId, totalScore, firstName = "A", lastName = "B") => ({
  memberId,
  totalScore,
  member: { firstName, lastName },
});

test("returns members appearing exactly requiredCount times", () => {
  const rows = [
    row("m1", 10), row("m1", 12), row("m1", 14), // m1: 3
    row("m2", 5), row("m2", 6),                   // m2: 2 (excluded)
    row("m3", 20), row("m3", 21), row("m3", 22),  // m3: 3
  ];
  const result = filterConsecutiveGreenMembers(rows, 3);
  assert.equal(result.length, 2);
  assert.deepEqual(result.map((r) => r.memberId).sort(), ["m1", "m3"]);
});

test("excludes members appearing more or fewer than requiredCount times", () => {
  const rows = [
    row("m1", 10), row("m1", 12),                // 2
    row("m2", 5), row("m2", 6), row("m2", 7), row("m2", 8), // 4
  ];
  assert.deepEqual(filterConsecutiveGreenMembers(rows, 3), []);
});

test("output is sorted by max totalScore descending", () => {
  const rows = [
    row("low", 1), row("low", 2), row("low", 3),
    row("high", 50), row("high", 60), row("high", 70),
    row("mid", 20), row("mid", 30), row("mid", 25),
  ];
  const result = filterConsecutiveGreenMembers(rows, 3);
  assert.deepEqual(result.map((r) => r.memberId), ["high", "mid", "low"]);
});

test("maxScore reflects the member's highest totalScore across the window", () => {
  const rows = [row("m1", 5), row("m1", 50), row("m1", 12)];
  const [only] = filterConsecutiveGreenMembers(rows, 3);
  assert.equal(only.maxScore, 50);
});

test("preserves the member object from the first row seen", () => {
  const rows = [
    row("m1", 10, "Alice", "A"),
    row("m1", 12, "Alice", "A"),
    row("m1", 14, "Alice", "A"),
  ];
  const [only] = filterConsecutiveGreenMembers(rows, 3);
  assert.equal(only.member.firstName, "Alice");
});

test("empty input returns empty array", () => {
  assert.deepEqual(filterConsecutiveGreenMembers([], 3), []);
});

test("requiredCount of 0 returns empty array (guard against misuse)", () => {
  const rows = [row("m1", 10)];
  assert.deepEqual(filterConsecutiveGreenMembers(rows, 0), []);
});

test("works with requiredCount=5 (the slide_21b case)", () => {
  const rows = [];
  for (let i = 0; i < 5; i++) rows.push(row("m1", i * 10));
  for (let i = 0; i < 4; i++) rows.push(row("m2", i * 10)); // only 4 — excluded
  const result = filterConsecutiveGreenMembers(rows, 5);
  assert.deepEqual(result.map((r) => r.memberId), ["m1"]);
});
