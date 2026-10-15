import { describe, expect, it } from "vitest";
import { canGeneratePpt, hasShowrunnerGrant } from "../ppt-generate-access";

describe("canGeneratePpt (K1.2 SC1/SC2)", () => {
  it.each([false, undefined])("denies linked LT grants without live active eligibility: %s", (pptMemberActive) => {
    for (const grant of [{ allowedPages: ["/showrunner"] }, { designations: ["showrunner"] }]) {
      expect(canGeneratePpt({ role: "LT_MEMBER", memberId: "m1", pptMemberActive, ...grant })).toBe(false);
    }
  });
  it.each(["SUPER_ADMIN", "CHAPTER_ADMIN"])("allows %s", (role) => {
    expect(canGeneratePpt({ role })).toBe(true);
  });

  it("allows an LT member with an active showrunner designation", () => {
    expect(canGeneratePpt({ role: "LT_MEMBER", memberId: "m1", pptMemberActive: true, designations: ["showrunner"] })).toBe(true);
  });

  it("allows an LT member granted the /showrunner page", () => {
    expect(canGeneratePpt({ role: "LT_MEMBER", memberId: "m1", pptMemberActive: true, allowedPages: ["/showrunner"] })).toBe(true);
  });

  it("denies an LT member without a showrunner grant, whatever their other designations", () => {
    expect(canGeneratePpt({ role: "LT_MEMBER", memberId: "m1", pptMemberActive: true, designations: [] })).toBe(false);
    expect(canGeneratePpt({ role: "LT_MEMBER", memberId: "m1", pptMemberActive: true, designations: ["president", "vp"] })).toBe(false);
    expect(canGeneratePpt({ role: "LT_MEMBER", memberId: "m1", pptMemberActive: true, allowedPages: ["/members"] })).toBe(false);
  });

  it("denies an LT member with no linked member, even with a showrunner grant", () => {
    expect(canGeneratePpt({ role: "LT_MEMBER", memberId: null, designations: ["showrunner"] })).toBe(false);
  });

  it("denies unknown or missing roles", () => {
    expect(canGeneratePpt({ role: "MEMBER", memberId: "m1", pptMemberActive: true, designations: ["showrunner"] })).toBe(false);
    expect(canGeneratePpt({ role: undefined })).toBe(false);
  });
});

describe("hasShowrunnerGrant", () => {
  it.each(["showrunner", " /showrunner/ "])("accepts the same legacy root grant as login: %j", (page) => {
    expect(hasShowrunnerGrant([page], [])).toBe(true);
  });

  it.each([
    "showrunner/decks", "/showrunner/decks", "showrunner-extra", "dashboard",
    "/dashboard", "roles", "https://example.invalid/showrunner", "//showrunner",
    "showrunner?admin=true", "showrunner#admin", "showrunner/../members",
    "showrunner%2fdecks", "showrunner\\decks", "showrunner//decks",
  ])("does not mint a root PPT grant from %j", (page) => {
    expect(hasShowrunnerGrant([page], [])).toBe(false);
    expect(canGeneratePpt({ role: "LT_MEMBER", memberId: "m1", pptMemberActive: true, allowedPages: [page] })).toBe(false);
  });

  it("keeps empty legacy page semantics separate from a Showrunner designation", () => {
    expect(hasShowrunnerGrant([], [])).toBe(false);
    expect(hasShowrunnerGrant([], ["showrunner"])).toBe(true);
    expect(canGeneratePpt({ role: "LT_MEMBER", allowedPages: ["showrunner"] })).toBe(false);
  });

  it("handles missing inputs", () => {
    expect(hasShowrunnerGrant(undefined, undefined)).toBe(false);
    expect(hasShowrunnerGrant(null, null)).toBe(false);
  });
});
