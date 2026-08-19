import { describe, it, expect } from "vitest";
import {
  selectableMeetingDays,
  isSelectableMeetingDay,
  createChapterSchema,
  updateChapterSchema,
} from "./chapter";
import { signupSchema } from "./signup";

describe("selectableMeetingDays", () => {
  it("offers Tuesday through Friday only", () => {
    expect([...selectableMeetingDays]).toEqual([
      "TUESDAY",
      "WEDNESDAY",
      "THURSDAY",
      "FRIDAY",
    ]);
  });

  it("does not include Sunday, Monday, or Saturday", () => {
    expect(selectableMeetingDays).not.toContain("SUNDAY");
    expect(selectableMeetingDays).not.toContain("MONDAY");
    expect(selectableMeetingDays).not.toContain("SATURDAY");
  });

  it("narrows Tuesday and rejects Sunday", () => {
    expect(isSelectableMeetingDay("TUESDAY")).toBe(true);
    expect(isSelectableMeetingDay("SUNDAY")).toBe(false);
  });
});

describe("createChapterSchema meetingDay", () => {
  const base = {
    name: "BNI Kronos",
    membershipFee: 0,
    currency: "INR" as const,
    timezone: "Asia/Kolkata",
  };

  it("accepts Wednesday", () => {
    const result = createChapterSchema.safeParse({ ...base, meetingDay: "WEDNESDAY" });
    expect(result.success).toBe(true);
  });

  it("rejects Sunday, Monday, and Saturday", () => {
    for (const meetingDay of ["SUNDAY", "MONDAY", "SATURDAY"]) {
      const result = createChapterSchema.safeParse({ ...base, meetingDay });
      expect(result.success).toBe(false);
    }
  });
});

describe("updateChapterSchema meetingDay", () => {
  it("rejects weekend days", () => {
    expect(updateChapterSchema.safeParse({ meetingDay: "SUNDAY" }).success).toBe(false);
    expect(updateChapterSchema.safeParse({ meetingDay: "MONDAY" }).success).toBe(false);
    expect(updateChapterSchema.safeParse({ meetingDay: "SATURDAY" }).success).toBe(false);
  });

  it("accepts Thursday", () => {
    expect(updateChapterSchema.safeParse({ meetingDay: "THURSDAY" }).success).toBe(true);
  });

  it("accepts a nullable tagline", () => {
    expect(updateChapterSchema.safeParse({ tagline: "Givers Gain" }).success).toBe(true);
    expect(updateChapterSchema.safeParse({ tagline: null }).success).toBe(true);
  });
});

describe("signupSchema meetingDay", () => {
  const base = {
    memberBandId: "51-60",
    chapterName: "BNI Kronos",
    adminEmail: "admin@example.com",
    adminFirstName: "Priya",
    adminLastName: "Shah",
    password: "correct-horse",
    confirmPassword: "correct-horse",
    skipLtSetup: true,
  };

  it("rejects Monday", () => {
    expect(signupSchema.safeParse({ ...base, meetingDay: "MONDAY" }).success).toBe(false);
  });

  it("accepts Tuesday", () => {
    expect(signupSchema.safeParse({ ...base, meetingDay: "TUESDAY" }).success).toBe(true);
  });
});
