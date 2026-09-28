import { describe, expect, it } from "vitest";
import {
  formatWelcomeSlideDate,
  formatWelcomeSlideDateFromDate,
} from "@/lib/ppt/welcome-date";

describe("formatWelcomeSlideDate", () => {
  it("formats ISO meeting dates for the welcome slide", () => {
    expect(formatWelcomeSlideDate("2026-09-30")).toBe("30 - September - 2026");
    expect(formatWelcomeSlideDate("2026-09-09")).toBe("9 - September - 2026");
  });

  it("passes through already-display dates", () => {
    expect(formatWelcomeSlideDate("09 September 2026")).toBe("09 September 2026");
  });

  it("falls back to today when empty", () => {
    const fixed = new Date(2026, 8, 28); // 28 Sep 2026 local
    expect(formatWelcomeSlideDate("", fixed)).toBe("28 - September - 2026");
    expect(formatWelcomeSlideDateFromDate(fixed)).toBe("28 - September - 2026");
  });
});
