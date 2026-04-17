import { test } from "node:test";
import assert from "node:assert/strict";
import { topByMetric } from "../../src/lib/ppt/rules/top-by-metric.mjs";

const row = (id, value, member = { firstName: "X", lastName: "Y" }) => ({ memberId: id, value, member });

test("returns the single member with the highest value", () => {
  const rows = [row("a", 3), row("b", 5), row("c", 4)];
  const result = topByMetric(rows);
  assert.equal(result.length, 1);
  assert.equal(result[0].memberId, "b");
  assert.equal(result[0].value, 5);
});

test("returns all tied members at the top", () => {
  const rows = [row("a", 5), row("b", 5), row("c", 4), row("d", 5)];
  const result = topByMetric(rows);
  assert.deepEqual(result.map((r) => r.memberId).sort(), ["a", "b", "d"]);
});

test("returns empty array when top value is 0", () => {
  const rows = [row("a", 0), row("b", 0), row("c", 0)];
  assert.deepEqual(topByMetric(rows), []);
});

test("returns empty array when top value is negative (shouldn't happen; defensive)", () => {
  const rows = [row("a", -1), row("b", -2)];
  assert.deepEqual(topByMetric(rows), []);
});

test("empty input returns empty array", () => {
  assert.deepEqual(topByMetric([]), []);
});

test("preserves member object on winners", () => {
  const rows = [
    row("a", 10, { firstName: "Alice", lastName: "A" }),
    row("b", 5, { firstName: "Bob", lastName: "B" }),
  ];
  const [winner] = topByMetric(rows);
  assert.equal(winner.member.firstName, "Alice");
});

test("handles decimal values (e.g. tyfcbValue as number)", () => {
  const rows = [row("a", 125000), row("b", 125000.5), row("c", 99999)];
  const result = topByMetric(rows);
  assert.deepEqual(result.map((r) => r.memberId), ["b"]);
});
