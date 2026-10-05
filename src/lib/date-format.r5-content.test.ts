import { describe, it, expect } from "vitest";
import { toDdMmmYyyy, toIsoDate, isValidSlotDate } from "./date-format";

/**
 * R5 item 7: the Speaker Rotation date input capped typing at 11 characters
 * (sized for "28-Apr-2026"), so "29 July 2026" was stored as "29 July 202" and
 * rendered with its last digit missing. Free-typed dates with a spelled month,
 * spaces or other separators must now normalise to the canonical dd-MMM-yyyy.
 */
describe("toDdMmmYyyy - spelled months and common separators", () => {
  it.each([
    ["29 July 2026", "29-Jul-2026"],
    ["5 Aug 2026", "05-Aug-2026"],
    ["29 september 2026", "29-Sep-2026"],
    ["29/07/2026", "29-Jul-2026"],
    ["29.07.2026", "29-Jul-2026"],
    ["29-July-2026", "29-Jul-2026"],
    ["  12   Aug   2026 ", "12-Aug-2026"],
    ["12 Aug, 2026", "12-Aug-2026"],
  ])("%s -> %s", (input, expected) => {
    expect(toDdMmmYyyy(input)).toBe(expected);
    expect(isValidSlotDate(input)).toBe(true);
  });

  it("still rejects a truncated year or a bad month rather than guessing", () => {
    expect(toDdMmmYyyy("29 July 202")).toBe("");
    expect(toDdMmmYyyy("29 Jly 2026")).toBe("");
    expect(toDdMmmYyyy("31 Apr 2026")).toBe("");
    expect(isValidSlotDate("29 July 202")).toBe(false);
  });

  it("feeds the native date picker", () => {
    expect(toIsoDate("29 July 2026")).toBe("2026-07-29");
  });
});
