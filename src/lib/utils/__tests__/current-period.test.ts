import { describe, it, expect } from "vitest";
import { getCurrentPeriodMonth, isInProgressMonth } from "../current-period";

// Kronos is Asia/Kolkata (UTC+5:30), meeting day Wednesday.
const KOLKATA = "Asia/Kolkata";
const NEW_YORK = "America/New_York";
const UTC = "UTC";

function at(iso: string): Date {
  return new Date(iso);
}

describe("getCurrentPeriodMonth — Kronos (Asia/Kolkata, Wednesday)", () => {
  it("Tuesday morning -> tomorrow's Wednesday meeting -> current = same month", () => {
    // Tuesday May 26 2026 09:00 IST = May 26 03:30 UTC
    expect(getCurrentPeriodMonth(at("2026-05-26T03:30:00Z"), "WEDNESDAY", KOLKATA)).toBe(
      "2026-05",
    );
  });

  it("Wednesday morning (meeting day, before cutoff) -> meeting is today -> current = same month", () => {
    // Wednesday May 27 2026 08:00 IST = May 27 02:30 UTC, no cutoff override -> 23:59
    expect(getCurrentPeriodMonth(at("2026-05-27T02:30:00Z"), "WEDNESDAY", KOLKATA)).toBe(
      "2026-05",
    );
  });

  it("Wednesday 21:30 IST with slipCutoff 21:30 -> right at boundary -> current = May", () => {
    // 21:30 IST = 16:00 UTC. cutoff "21:30" -> nowMinutes (1290) NOT > cutoffMinutes (1290).
    expect(
      getCurrentPeriodMonth(at("2026-05-27T16:00:00Z"), "WEDNESDAY", KOLKATA, "21:30"),
    ).toBe("2026-05");
  });

  it("Wednesday 21:31 IST with slipCutoff 21:30 -> past boundary -> current = June", () => {
    // 21:31 IST = 16:01 UTC. Past cutoff -> next week's meeting = Wed Jun 3 -> June.
    expect(
      getCurrentPeriodMonth(at("2026-05-27T16:01:00Z"), "WEDNESDAY", KOLKATA, "21:30"),
    ).toBe("2026-06");
  });

  it("Thursday 00:30 IST (day after May meeting) -> current = June", () => {
    // Thursday May 28 2026 00:30 IST = May 27 19:00 UTC
    expect(getCurrentPeriodMonth(at("2026-05-27T19:00:00Z"), "WEDNESDAY", KOLKATA)).toBe(
      "2026-06",
    );
  });

  it("Thursday Apr 30 IST -> next meeting Wed May 6 -> current = May", () => {
    // Thursday Apr 30 2026 10:00 IST = Apr 30 04:30 UTC
    expect(getCurrentPeriodMonth(at("2026-04-30T04:30:00Z"), "WEDNESDAY", KOLKATA)).toBe(
      "2026-05",
    );
  });
});

describe("getCurrentPeriodMonth — UTC midnight boundary", () => {
  it("UTC instant late on Sat in NY = Sun in Kolkata -> next Wed -> current = current month", () => {
    // Sat May 30 23:00 NY time = May 31 03:00 UTC = May 31 08:30 IST (Sunday)
    // Sunday in IST -> next Wed = Jun 3 -> current = June
    expect(getCurrentPeriodMonth(at("2026-05-31T03:00:00Z"), "WEDNESDAY", KOLKATA)).toBe(
      "2026-06",
    );
    // Same instant in NY: Sat May 30 -> next Wed = Jun 3 -> June
    expect(getCurrentPeriodMonth(at("2026-05-31T03:00:00Z"), "WEDNESDAY", NEW_YORK)).toBe(
      "2026-06",
    );
  });
});

describe("getCurrentPeriodMonth — Monday-meeting chapter in UTC", () => {
  it("Sunday -> tomorrow's Monday meeting -> current = same month", () => {
    expect(getCurrentPeriodMonth(at("2026-05-03T12:00:00Z"), "MONDAY", UTC)).toBe("2026-05");
  });

  it("Monday 11:00 UTC (before end-of-day) -> meeting is today -> current = same month", () => {
    expect(getCurrentPeriodMonth(at("2026-05-04T11:00:00Z"), "MONDAY", UTC)).toBe("2026-05");
  });

  it("Tuesday 00:30 UTC (right after Monday meeting day ends) -> current = next week's", () => {
    expect(getCurrentPeriodMonth(at("2026-05-05T00:30:00Z"), "MONDAY", UTC)).toBe("2026-05");
  });

  it("Last Monday of month, after cutoff -> current = next month", () => {
    // Mon Jun 29 23:00 UTC, default cutoff 23:59 -> still today's meeting -> June
    expect(getCurrentPeriodMonth(at("2026-06-29T23:00:00Z"), "MONDAY", UTC)).toBe("2026-06");
    // Tue Jun 30 01:00 UTC -> next meeting Jul 6 -> July
    expect(getCurrentPeriodMonth(at("2026-06-30T01:00:00Z"), "MONDAY", UTC)).toBe("2026-07");
  });
});

describe("isInProgressMonth", () => {
  it("returns true for a score whose month matches the current period", () => {
    expect(
      isInProgressMonth("2026-05", at("2026-05-26T03:30:00Z"), "WEDNESDAY", KOLKATA),
    ).toBe(true);
  });

  it("returns false for a score from the prior period", () => {
    expect(
      isInProgressMonth("2026-04", at("2026-05-26T03:30:00Z"), "WEDNESDAY", KOLKATA),
    ).toBe(false);
  });

  it("returns false for a score from a future period", () => {
    expect(
      isInProgressMonth("2026-07", at("2026-05-26T03:30:00Z"), "WEDNESDAY", KOLKATA),
    ).toBe(false);
  });
});
