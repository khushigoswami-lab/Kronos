import { describe, it, expect } from "vitest";
import { aggregatePerformanceReport } from "../performance-report";

describe("aggregatePerformanceReport", () => {
  it("aggregates member metrics into summary totals", () => {
    const result = aggregatePerformanceReport("2026-05", [
      {
        memberId: "m1",
        memberName: "Jane Doe",
        company: "Acme",
        oneToOnes: 4,
        referralsGiven: 10,
        referralsReceived: 5,
        visitorsInvited: 2,
        tyfcbValue: 1500,
        attendanceRate: 90,
        attendanceCount: 9,
        totalMeetings: 10,
      },
      {
        memberId: "m2",
        memberName: "Bob Smith",
        company: "Beta",
        oneToOnes: 2,
        referralsGiven: 6,
        referralsReceived: 3,
        visitorsInvited: 1,
        tyfcbValue: 500,
        attendanceRate: 80,
        attendanceCount: 8,
        totalMeetings: 10,
      },
    ]);

    expect(result.summary.oneToOnesTotal).toBe(6);
    expect(result.summary.referralsGivenTotal).toBe(16);
    expect(result.summary.revenueTotal).toBe(2000);
    expect(result.summary.averageAttendanceRate).toBe(85);
    expect(result.members).toHaveLength(2);
    expect(result.members[0].name).toBe("Jane Doe");
  });
});
