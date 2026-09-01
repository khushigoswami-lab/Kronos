import { describe, it, expect } from "vitest";
import { MEMBER_BANDS, memberBandUpperBound, signupSchema } from "./signup";

const baseSignup = {
  memberBandId: "51-60" as const,
  chapterName: "Test Chapter",
  adminEmail: "admin@example.com",
  meetingDay: "TUESDAY" as const,
  adminFirstName: "Priya",
  adminLastName: "Shah",
  password: "correct-horse",
  confirmPassword: "correct-horse",
};

describe("signupSchema LT setup fields", () => {
  it("accepts skipLtSetup true without ltRoleCount", () => {
    const result = signupSchema.safeParse({
      ...baseSignup,
      skipLtSetup: true,
    });
    expect(result.success).toBe(true);
  });

  it("rejects skipLtSetup false when ltRoleCount is missing", () => {
    const result = signupSchema.safeParse({
      ...baseSignup,
      skipLtSetup: false,
    });
    expect(result.success).toBe(false);
  });

  it("rejects skipLtSetup false when ltRoleCount is negative", () => {
    const result = signupSchema.safeParse({
      ...baseSignup,
      skipLtSetup: false,
      ltRoleCount: -1,
    });
    expect(result.success).toBe(false);
  });

  it("accepts skipLtSetup false with ltRoleCount 0", () => {
    const result = signupSchema.safeParse({
      ...baseSignup,
      skipLtSetup: false,
      ltRoleCount: 0,
    });
    expect(result.success).toBe(true);
  });

  it("accepts skipLtSetup false with ltRoleCount 3", () => {
    const result = signupSchema.safeParse({
      ...baseSignup,
      skipLtSetup: false,
      ltRoleCount: 3,
    });
    expect(result.success).toBe(true);
  });
});

describe("MEMBER_BANDS", () => {
  it("defines 14 bands from under-30 through 151-200", () => {
    expect(MEMBER_BANDS.map((b) => b.id)).toEqual([
      "under-30",
      "31-40",
      "41-50",
      "51-60",
      "61-70",
      "71-80",
      "81-90",
      "91-100",
      "101-110",
      "111-120",
      "121-130",
      "131-140",
      "141-150",
      "151-200",
    ]);
  });

  it("sets seat ceilings from 30 up through 200", () => {
    expect(MEMBER_BANDS.map((b) => b.upperBound)).toEqual([
      30, 40, 50, 60, 70, 80, 90, 100, 110, 120, 130, 140, 150, 200,
    ]);
  });

  it("labels use an en dash and match the id range", () => {
    expect(MEMBER_BANDS[0].label).toBe("Under 30 members");
    expect(MEMBER_BANDS[1].label).toBe("31–40 members");
    expect(MEMBER_BANDS[2].label).toBe("41–50 members");
    expect(MEMBER_BANDS[3].label).toBe("51–60 members");
    expect(MEMBER_BANDS[13].label).toBe("151–200 members");
  });

  it("memberBandUpperBound resolves a known id", () => {
    expect(memberBandUpperBound("under-30")).toBe(30);
    expect(memberBandUpperBound("31-40")).toBe(40);
    expect(memberBandUpperBound("41-50")).toBe(50);
    expect(memberBandUpperBound("61-70")).toBe(70);
  });

  it("memberBandUpperBound throws for the old, now-removed id", () => {
    expect(() => memberBandUpperBound("30-50")).toThrow(/Unknown member band/);
  });
});
