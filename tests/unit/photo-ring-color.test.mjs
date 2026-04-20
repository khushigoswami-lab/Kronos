import { test } from "node:test";
import assert from "node:assert/strict";
// Run with: node --test tests/unit/photo-ring-color.test.mjs
import {
  colorStatusToHex,
  prevMonthKeyFromMeetingDate,
} from "../../src/lib/ppt/rules/photo-ring-color.mjs";

// ── colorStatusToHex ───────────────────────────────────────────────────────
test("GREEN → #4caf50", () => {
  assert.equal(colorStatusToHex("GREEN"), "#4caf50");
});

test("AMBER → #ff9800", () => {
  assert.equal(colorStatusToHex("AMBER"), "#ff9800");
});

test("RED → #f44336", () => {
  assert.equal(colorStatusToHex("RED"), "#f44336");
});

test("GREY → #9e9e9e", () => {
  assert.equal(colorStatusToHex("GREY"), "#9e9e9e");
});

test("unknown/null color status → null", () => {
  assert.equal(colorStatusToHex(null), null);
  assert.equal(colorStatusToHex(undefined), null);
  assert.equal(colorStatusToHex("FOO"), null);
});

// ── prevMonthKeyFromMeetingDate ────────────────────────────────────────────
test("'20 April 2026' → '2026-03'", () => {
  assert.equal(prevMonthKeyFromMeetingDate("20 April 2026"), "2026-03");
});

test("'5 January 2026' → '2025-12' (year rollover)", () => {
  assert.equal(prevMonthKeyFromMeetingDate("5 January 2026"), "2025-12");
});

test("'1 March 2026' → '2026-02'", () => {
  assert.equal(prevMonthKeyFromMeetingDate("1 March 2026"), "2026-02");
});

test("'20 - April - 2026' dashed format → '2026-03'", () => {
  assert.equal(prevMonthKeyFromMeetingDate("20 - April - 2026"), "2026-03");
});

test("ISO date '2026-04-20' → '2026-03'", () => {
  assert.equal(prevMonthKeyFromMeetingDate("2026-04-20"), "2026-03");
});

test("invalid string → falls back to now()-1month", () => {
  const out = prevMonthKeyFromMeetingDate("not a date");
  assert.match(out, /^\d{4}-\d{2}$/);
});

test("undefined → falls back to now()-1month", () => {
  const out = prevMonthKeyFromMeetingDate(undefined);
  assert.match(out, /^\d{4}-\d{2}$/);
});

test("explicit referenceNow is honored for fallback", () => {
  const ref = new Date("2026-02-15T10:00:00Z");
  assert.equal(prevMonthKeyFromMeetingDate(undefined, ref), "2026-01");
  assert.equal(prevMonthKeyFromMeetingDate("garbage", ref), "2026-01");
});
