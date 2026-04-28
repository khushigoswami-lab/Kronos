import { describe, it, expect } from "vitest";
import {
  toDdMmmYyyy,
  toIsoDate,
  isValidSlotDate,
} from "./date-format";

/**
 * Tests for the slot-date helpers used by SlotListField.
 *
 * Storage format (canonical) is `dd-mmm-yyyy` (e.g. "28-Apr-2026"). On read we
 * accept three shapes for backward-compat:
 *   - `dd-mmm-yyyy` — current canonical
 *   - `yyyy-mm-dd`  — emitted by C7 v1 HTML5 date picker
 *   - `dd-mm-yyyy`  — legacy free-text entries
 * On write we normalise to `dd-mmm-yyyy`.
 */

describe("toDdMmmYyyy", () => {
  it("returns empty string for empty/undefined/null input", () => {
    expect(toDdMmmYyyy("")).toBe("");
    expect(toDdMmmYyyy(undefined)).toBe("");
    expect(toDdMmmYyyy(null)).toBe("");
  });

  it("converts ISO yyyy-mm-dd to dd-MMM-yyyy", () => {
    expect(toDdMmmYyyy("2026-04-10")).toBe("10-Apr-2026");
    expect(toDdMmmYyyy("2026-12-01")).toBe("01-Dec-2026");
    expect(toDdMmmYyyy("2026-01-31")).toBe("31-Jan-2026");
  });

  it("converts legacy dd-mm-yyyy to dd-MMM-yyyy", () => {
    expect(toDdMmmYyyy("10-04-2026")).toBe("10-Apr-2026");
    expect(toDdMmmYyyy("01-12-2026")).toBe("01-Dec-2026");
  });

  it("zero-pads days/months when input is single-digit (yyyy-m-d)", () => {
    expect(toDdMmmYyyy("2026-4-1")).toBe("01-Apr-2026");
  });

  it("zero-pads days when input is single-digit dd-mm-yyyy", () => {
    expect(toDdMmmYyyy("1-4-2026")).toBe("01-Apr-2026");
  });

  it("passes through dd-MMM-yyyy unchanged (canonical format)", () => {
    expect(toDdMmmYyyy("10-Apr-2026")).toBe("10-Apr-2026");
    expect(toDdMmmYyyy("28-Apr-2026")).toBe("28-Apr-2026");
  });

  it("normalises mixed-case month abbreviations (e.g. APR, apr) to title case", () => {
    expect(toDdMmmYyyy("10-APR-2026")).toBe("10-Apr-2026");
    expect(toDdMmmYyyy("10-apr-2026")).toBe("10-Apr-2026");
  });

  it("returns empty for unparseable garbage rather than crashing", () => {
    expect(toDdMmmYyyy("not a date")).toBe("");
    expect(toDdMmmYyyy("2026-13-40")).toBe("");
    expect(toDdMmmYyyy("32-04-2026")).toBe("");
  });

  it("trims surrounding whitespace before parsing", () => {
    expect(toDdMmmYyyy("  10-04-2026  ")).toBe("10-Apr-2026");
  });
});

describe("toIsoDate (for HTML5 date input value)", () => {
  it("returns empty string for empty input", () => {
    expect(toIsoDate("")).toBe("");
    expect(toIsoDate(undefined)).toBe("");
  });

  it("converts dd-MMM-yyyy to yyyy-mm-dd", () => {
    expect(toIsoDate("10-Apr-2026")).toBe("2026-04-10");
    expect(toIsoDate("01-Dec-2026")).toBe("2026-12-01");
  });

  it("converts legacy dd-mm-yyyy to yyyy-mm-dd", () => {
    expect(toIsoDate("10-04-2026")).toBe("2026-04-10");
  });

  it("passes through yyyy-mm-dd unchanged (zero-padded)", () => {
    expect(toIsoDate("2026-04-10")).toBe("2026-04-10");
    expect(toIsoDate("2026-4-1")).toBe("2026-04-01");
  });

  it("returns empty for unparseable input", () => {
    expect(toIsoDate("garbage")).toBe("");
  });
});

describe("isValidSlotDate", () => {
  it("treats empty as valid (date is optional in the slot)", () => {
    expect(isValidSlotDate("")).toBe(true);
    expect(isValidSlotDate(undefined)).toBe(true);
  });

  it("accepts all three canonical formats", () => {
    expect(isValidSlotDate("10-Apr-2026")).toBe(true);
    expect(isValidSlotDate("10-04-2026")).toBe(true);
    expect(isValidSlotDate("2026-04-10")).toBe(true);
  });

  it("rejects unparseable values", () => {
    expect(isValidSlotDate("not-a-date")).toBe(false);
    expect(isValidSlotDate("32-04-2026")).toBe(false);
  });
});
