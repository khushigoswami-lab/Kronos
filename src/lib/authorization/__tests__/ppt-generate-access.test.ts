import { describe, expect, it } from "vitest";
import { canGeneratePpt, hasShowrunnerGrant } from "../ppt-generate-access";

describe("canGeneratePpt (K1.2 SC1/SC2)", () => {
  it.each(["SUPER_ADMIN", "CHAPTER_ADMIN"])("allows %s", (role) => {
    expect(canGeneratePpt({ role })).toBe(true);
  });

  it("allows an LT member with an active showrunner designation", () => {
    expect(canGeneratePpt({ role: "LT_MEMBER", memberId: "m1", designations: ["showrunner"] })).toBe(true);
  });

  it("allows an LT member granted the /showrunner page", () => {
    expect(canGeneratePpt({ role: "LT_MEMBER", memberId: "m1", allowedPages: ["/showrunner"] })).toBe(true);
  });

  it("denies an LT member without a showrunner grant, whatever their other designations", () => {
    expect(canGeneratePpt({ role: "LT_MEMBER", memberId: "m1", designations: [] })).toBe(false);
    expect(canGeneratePpt({ role: "LT_MEMBER", memberId: "m1", designations: ["president", "vp"] })).toBe(false);
    expect(canGeneratePpt({ role: "LT_MEMBER", memberId: "m1", allowedPages: ["/members"] })).toBe(false);
  });

  it("denies an LT member with no linked member, even with a showrunner grant", () => {
    expect(canGeneratePpt({ role: "LT_MEMBER", memberId: null, designations: ["showrunner"] })).toBe(false);
  });

  it("denies unknown or missing roles", () => {
    expect(canGeneratePpt({ role: "MEMBER", memberId: "m1", designations: ["showrunner"] })).toBe(false);
    expect(canGeneratePpt({ role: undefined })).toBe(false);
  });
});

describe("hasShowrunnerGrant", () => {
  it("handles missing inputs", () => {
    expect(hasShowrunnerGrant(undefined, undefined)).toBe(false);
    expect(hasShowrunnerGrant(null, null)).toBe(false);
  });
});
