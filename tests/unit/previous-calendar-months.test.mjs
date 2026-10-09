import { test } from "node:test";
import assert from "node:assert/strict";
import { previousCalendarMonths } from "../../src/lib/ppt/rules/previous-calendar-months.mjs";

for (const [period, count, expected] of [
  ["2026-10", 3, ["2026-09", "2026-08", "2026-07"]],
  ["2026-02", 3, ["2026-01", "2025-12", "2025-11"]],
  ["2026-01", 1, ["2025-12"]],
  ["2026-03", 5, ["2026-02", "2026-01", "2025-12", "2025-11", "2025-10"]],
  ["2026-01", 13, ["2025-12", "2025-11", "2025-10", "2025-09", "2025-08", "2025-07", "2025-06", "2025-05", "2025-04", "2025-03", "2025-02", "2025-01", "2024-12"]],
  ["0100-01", 1, ["0099-12"]],
  ["2026-10", 0, []],
  ["2026-10", -1, []],
]) {
  test(`${period}: returns exactly ${count} prior calendar months, newest first`, () => {
    assert.deepEqual(previousCalendarMonths(period, count), expected);
  });
}

for (const month of ["2026-13", "2026-00", "2026-1", "26-01", "2026", "invalid", "", " 2026-01", "2026-01\n", "2026-01-01", null, undefined, 202610]) {
  test(`rejects invalid month ${JSON.stringify(month)}`, () => {
    assert.throws(() => previousCalendarMonths(month, 3), /Invalid month/);
  });
}

test("zero count still validates the current month", () => {
  assert.throws(() => previousCalendarMonths("2026-13", 0), /Invalid month/);
});

for (const count of [0.5, NaN, Infinity, "3", undefined]) {
  test(`rejects invalid count ${String(count)} instead of returning a partial window`, () => {
    assert.throws(() => previousCalendarMonths("2026-10", count), /Invalid month count/);
  });
}
