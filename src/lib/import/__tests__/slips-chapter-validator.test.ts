import { describe, expect, it } from "vitest";
import { validateSlipsChapterName } from "../slips-chapter-validator";

describe("strict Slips chapter labels", () => {
  it.each([
    ["Kronos", "Kronos"], ["  bNi   KRONOS  ", "Kronos"], ["kronos", "BNI Kronos"],
    ["  BNI  East\t Kronos ", "East Kronos"], ["Kronos-East", "kronos-east"],
  ])("accepts supported formatting %j for %j", (report, configured) => {
    expect(validateSlipsChapterName(report, configured)).toEqual({ isValid: true, errors: [], warnings: [] });
  });
  it.each([
    ["BNI Kronos East", "Kronos"], ["East Kronos", "Kronos"], ["Kronos", "Kronos East"],
    ["Kronos", "East Kronos"], ["Test_Kronos", "Kronos"], ["Kronos-East", "Kronos East"],
    ["BNIKronos", "Kronos"], ["Kronos", ""], ["", "Kronos"], ["Chapter:", "Kronos"],
  ])("rejects distinct or missing label %j for %j", (report, configured) => {
    expect(validateSlipsChapterName(report, configured)).toMatchObject({ isValid: false,
      errors: [{ field: "chapterName", severity: "error" }], warnings: [] });
  });
});
