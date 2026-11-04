import { describe, expect, it } from "vitest";
import { fileNameSlug, utcDateStamp } from "../export-file-name";

// Epoch fixtures: day 0 of the epoch is 1970-01-01 (UTC). Every expected stamp below is counted by hand from it.
const DAY_MS = 86_400_000;

describe("D3-NAME file name helpers", () => {
  it("stamps the UTC date, not the local date", () => {
    expect(utcDateStamp(new Date(0))).toBe("1970-01-01");
    expect(utcDateStamp(new Date(DAY_MS - 1))).toBe("1970-01-01"); // last millisecond of day 0
    expect(utcDateStamp(new Date(DAY_MS))).toBe("1970-01-02");
    expect(utcDateStamp(new Date(59 * DAY_MS))).toBe("1970-03-01"); // 31 + 28 days after day 0
    expect(utcDateStamp(new Date(789 * DAY_MS))).toBe("1972-02-29"); // 365 + 365 + 59 days: a leap day
  });

  it.each([
    ["kronos", "kronos"],
    ["Kronos Chapter", "kronos-chapter"],
    ["  --Kronos__2--  ", "kronos-2"],
    ["../../etc/passwd", "etc-passwd"],
    ['a/b\\c:d*e?"f<g>h|i', "a-b-c-d-e-f-g-h-i"],
    ["CON", "con"],
    ["நிலா", "chapter"],
    ["", "chapter"],
    ["   ", "chapter"],
    [null, "chapter"],
    [undefined, "chapter"],
    ["a".repeat(80), "a".repeat(60)],
    [`${"a".repeat(59)}-b`, "a".repeat(59)],
  ])("fileNameSlug(%j) is %j", (input, expected) => {
    expect(fileNameSlug(input as string | null | undefined)).toBe(expected);
  });
});
