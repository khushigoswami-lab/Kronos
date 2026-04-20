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

// ── console.warn on unparseable non-empty string ───────────────────────────
function captureWarn(fn) {
  const original = console.warn;
  const calls = [];
  console.warn = (...args) => { calls.push(args); };
  try { fn(); } finally { console.warn = original; }
  return calls;
}

test("unparseable non-empty string emits console.warn", () => {
  const ref = new Date("2026-02-15T10:00:00Z");
  const calls = captureWarn(() => {
    prevMonthKeyFromMeetingDate("garbage", ref);
  });
  assert.equal(calls.length, 1, "expected exactly one console.warn call");
  assert.match(String(calls[0][0]), /unparseable meetingDate/i);
});

test("undefined meetingDate does NOT emit console.warn", () => {
  const ref = new Date("2026-02-15T10:00:00Z");
  const calls = captureWarn(() => {
    prevMonthKeyFromMeetingDate(undefined, ref);
  });
  assert.equal(calls.length, 0, "undefined is the documented silent fallback");
});

test("null meetingDate does NOT emit console.warn", () => {
  const ref = new Date("2026-02-15T10:00:00Z");
  const calls = captureWarn(() => {
    prevMonthKeyFromMeetingDate(null, ref);
  });
  assert.equal(calls.length, 0, "null is the documented silent fallback");
});

test("empty-string meetingDate does NOT emit console.warn", () => {
  const ref = new Date("2026-02-15T10:00:00Z");
  const calls = captureWarn(() => {
    prevMonthKeyFromMeetingDate("   ", ref); // all whitespace
  });
  assert.equal(calls.length, 0, "whitespace-only is treated as empty");
  const calls2 = captureWarn(() => {
    prevMonthKeyFromMeetingDate("", ref);
  });
  assert.equal(calls2.length, 0, "empty string is the documented silent fallback");
});

test("valid meetingDate does NOT emit console.warn", () => {
  const calls = captureWarn(() => {
    prevMonthKeyFromMeetingDate("20 April 2026");
  });
  assert.equal(calls.length, 0);
});
