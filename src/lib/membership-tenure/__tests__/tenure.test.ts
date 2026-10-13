import { describe, expect, it } from "vitest";
import { parseMembershipTenure } from "../parser";
import { formatMembershipTenure } from "../formatter";
import { planMembershipTenureImport } from "../import";

describe("membership tenure contract", () => {
  it.each([
    ["1 year", 12], ["2 years (1 month)", 25], ["1 year (2 months)", 14],
    ["11 months", 11], ["1 month", 1], ["0 years (0 months)", 0],
    ["2 years 3 months", 27], [" 5 years (0 months) ", 60],
  ])("parses cumulative length %s", (text, months) => {
    expect(parseMembershipTenure(text)).toEqual({ ok: true, months });
  });
  it.each(["", "junk", "2 years trailing", "-1 month", "1.5 years", "1 year (2 months", "2 months)", "2147483648 months", "999999999999999999999 years"])("refuses malformed/overflow %s", text => {
    expect(parseMembershipTenure(text).ok).toBe(false);
  });
  it.each([null, undefined, -12, 0, 1, 11, NaN, Infinity])("hides unknown/under-year %s", months => {
    expect(formatMembershipTenure(months)).toBe("");
  });
  it.each([[12, "1 Year In BNI"], [23, "1 Year In BNI"], [24, "2 Years In BNI"], [65, "5 Years In BNI"]])("formats completed years %s", (months, text) => {
    expect(formatMembershipTenure(months)).toBe(text);
  });
});

describe("exact active chapter import plan", () => {
  const member = { id: "m1", chapterId: "a", status: "ACTIVE", firstName: " Test ", lastName: "Member", bniTotalMonths: 12, updatedAt: new Date("2026-10-01Z") };
  const row = { firstName: "Test", lastName: " Member ", cumulativeLength: "2 years (1 month)", sourceLine: 8 };
  it("preserves case, uses outer trim only and retains originals", () => {
    const manifest = planMembershipTenureImport("a", [row, { ...row, firstName: "test" }, { ...row, firstName: "Test Bad", cumulativeLength: "wrong" }], [member]);
    expect(manifest.map(r => r.status)).toEqual(["matched", "unmatched", "refused"]);
    expect(manifest[0]).toMatchObject({ sourceLine: 8, memberId: "m1", previousBniTotalMonths: 12, importedMonths: 25 });
    expect(manifest[2].importedMonths).toBeNull();
  });
  it.each(["malformed", "2147483648 months"])("skips every exact duplicate target while retaining refusal reason: %s", bad => {
    const result = planMembershipTenureImport("a", [row, { ...row, cumulativeLength: bad, sourceLine: 9 }], [member]);
    expect(result.map(r => r.status)).toEqual(["duplicate", "duplicate"]);
    expect(result[0].reason).toContain("all skipped");
    expect(result[1].reason).toContain(bad === "malformed" ? "Malformed cumulative length" : "Cumulative length exceeds PostgreSQL Int range");
    expect(result[1].reason).toContain("all skipped");
    expect(result[1].importedMonths).toBeNull();
    expect(result[1].sourceLine).toBe(9);
    expect(result[1].memberId).toBe("m1");
  });
  it("retains each refusal when every duplicate duration is invalid", () => {
    const result = planMembershipTenureImport("a", [{ ...row, cumulativeLength: "malformed" }, { ...row, cumulativeLength: "2147483648 months" }], [member]);
    expect(result.map(r => r.status)).toEqual(["duplicate", "duplicate"]);
    expect(result[0].reason).toContain("Malformed cumulative length");
    expect(result[1].reason).toContain("Cumulative length exceeds PostgreSQL Int range");
  });
  it("never matches an inactive or other-chapter member", () => {
    expect(planMembershipTenureImport("a", [row], [{ ...member, status: "DROPPED" }, { ...member, id: "foreign", chapterId: "b" }])[0].status).toBe("unmatched");
  });
  it("lists every ambiguous candidate without choosing one", () => {
    const result = planMembershipTenureImport("a", [row], [member, { ...member, id: "m2" }])[0];
    expect(result).toMatchObject({ status: "ambiguous", memberId: null, candidateMemberIds: ["m1", "m2"] });
  });
  it("refuses all duplicate source targets even when values agree", () => {
    expect(planMembershipTenureImport("a", [row, row], [member]).map(r => r.status)).toEqual(["duplicate", "duplicate"]);
  });
});
