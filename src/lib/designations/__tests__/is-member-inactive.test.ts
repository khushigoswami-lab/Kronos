import { describe, expect, it } from "vitest";
import { isMemberInactive } from "../is-member-inactive";

describe("isMemberInactive (K3.1 SC2)", () => {
  it("is false for an ACTIVE member", () => {
    expect(isMemberInactive("ACTIVE")).toBe(false);
  });

  it.each(["INACTIVE", "ON_LEAVE"])("is true for %s", (status) => {
    expect(isMemberInactive(status)).toBe(true);
  });

  it("treats a missing status (older server) as active so nothing is wrongly locked", () => {
    expect(isMemberInactive(undefined)).toBe(false);
    expect(isMemberInactive(null)).toBe(false);
  });
});
