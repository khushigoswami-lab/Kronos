import { test } from "node:test";
import assert from "node:assert/strict";
import { previousCalendarMonth } from "../../src/lib/ppt/rules/previous-calendar-month.mjs";

test("April 17 2026 → 2026-03", () => {
  assert.equal(previousCalendarMonth(new Date("2026-04-17T10:00:00Z")), "2026-03");
});

test("January 5 → previous December of prior year", () => {
  assert.equal(previousCalendarMonth(new Date("2026-01-05T10:00:00Z")), "2025-12");
});

test("first of the month still returns previous month", () => {
  assert.equal(previousCalendarMonth(new Date("2026-04-01T10:00:00Z")), "2026-03");
});

test("December 31 → November same year", () => {
  assert.equal(previousCalendarMonth(new Date("2026-12-31T23:59:59Z")), "2026-11");
});

test("defaults to new Date() when no arg", () => {
  const out = previousCalendarMonth();
  assert.match(out, /^\d{4}-\d{2}$/);
});
