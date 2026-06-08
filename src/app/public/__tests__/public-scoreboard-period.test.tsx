import { describe, it, expect } from "vitest";
import { buildPeriodEntries } from "@/lib/utils/period-utils";

describe("buildPeriodEntries for leaderboard", () => {
  it("produces 3 entries centered on currentPeriod", () => {
    const entries = buildPeriodEntries("2026-05");
    expect(entries).toHaveLength(3);
    expect(entries[0].kind).toBe("past");
    expect(entries[1].kind).toBe("current");
    expect(entries[2].kind).toBe("future");
    expect(entries[1].endMonth).toBe("2026-05");
  });

  it("disables past entry when pastDisabled=true", () => {
    const entries = buildPeriodEntries("2026-05", { pastDisabled: true });
    expect(entries[0].disabled).toBe(true);
    expect(entries[1].disabled).toBeFalsy();
  });
});
