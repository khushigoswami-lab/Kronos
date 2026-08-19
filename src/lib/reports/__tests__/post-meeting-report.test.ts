import { describe, it, expect } from "vitest";
import {
  aggregatePostMeetingReport,
  extractMeetingActivity,
} from "../post-meeting-report";

describe("extractMeetingActivity", () => {
  it("uses slipsDraft when meetingDate matches", () => {
    const activity = extractMeetingActivity("2026-05-14", [
      {
        reportType: "MONTHLY",
        oneToOnes: 0,
        referralsGiven: 0,
        referralsReceived: 0,
        visitorsInvited: 0,
        tyfcbValue: 0,
        rawRowData: {
          slipsDraft: {
            meetingDate: "2026-05-14",
            oneToOnes: 2,
            referralsGiven: 5,
            referralsReceived: 3,
            visitorsInvited: 1,
            tyfcbValue: 500,
          },
        },
      },
    ]);

    expect(activity.oneToOnes).toBe(2);
    expect(activity.referralsGiven).toBe(5);
    expect(activity.revenueGenerated).toBe(500);
  });

  it("falls back to CURRENT_MONTH row when no matching slipsDraft", () => {
    const activity = extractMeetingActivity("2026-05-14", [
      {
        reportType: "CURRENT_MONTH",
        oneToOnes: 1,
        referralsGiven: 4,
        referralsReceived: 2,
        visitorsInvited: 1,
        tyfcbValue: 250,
        rawRowData: null,
      },
    ]);

    expect(activity.referralsGiven).toBe(4);
    expect(activity.revenueGenerated).toBe(250);
  });

  it("returns zeros when no activity data exists", () => {
    const activity = extractMeetingActivity("2026-05-14", []);
    expect(activity).toEqual({
      oneToOnes: 0,
      referralsGiven: 0,
      referralsReceived: 0,
      visitorsInvited: 0,
      revenueGenerated: 0,
    });
  });
});

describe("aggregatePostMeetingReport", () => {
  it("aggregates attendance and activity into summary totals", () => {
    const result = aggregatePostMeetingReport("2026-05-14", [
      {
        memberId: "m1",
        name: "Jane Doe",
        company: "Acme",
        attendanceStatus: "PRESENT",
        activity: {
          oneToOnes: 2,
          referralsGiven: 6,
          referralsReceived: 3,
          visitorsInvited: 1,
          revenueGenerated: 800,
        },
      },
      {
        memberId: "m2",
        name: "Bob Smith",
        company: "Beta",
        attendanceStatus: "ABSENT",
        activity: {
          oneToOnes: 1,
          referralsGiven: 4,
          referralsReceived: 1,
          visitorsInvited: 0,
          revenueGenerated: 200,
        },
      },
    ]);

    expect(result.summary.meetingDate).toBe("2026-05-14");
    expect(result.summary.oneToOnesTotal).toBe(3);
    expect(result.summary.referralsGivenTotal).toBe(10);
    expect(result.summary.revenueTotal).toBe(1000);
    expect(result.summary.attendance.present).toBe(1);
    expect(result.summary.attendance.absent).toBe(1);
    expect(result.summary.attendance.attendanceRate).toBe(50);
    expect(result.members[0].name).toBe("Jane Doe");
  });

  it("adds role completion, highlights, and missing data alerts to report extras", () => {
    const result = aggregatePostMeetingReport(
      "2026-05-14",
      [
        {
          memberId: "m1",
          name: "Jane Doe",
          company: "Acme",
          attendanceStatus: "PRESENT",
          activity: {
            oneToOnes: 2,
            referralsGiven: 6,
            referralsReceived: 3,
            visitorsInvited: 1,
            revenueGenerated: 800,
          },
        },
        {
          memberId: "m2",
          name: "Bob Smith",
          company: "Beta",
          attendanceStatus: "ABSENT",
          activity: {
            oneToOnes: 1,
            referralsGiven: 4,
            referralsReceived: 1,
            visitorsInvited: 0,
            revenueGenerated: 200,
          },
        },
      ],
      {
        roleCompletion: { completed: 2, open: 3, total: 5 },
        missingDataAlerts: [
          {
            memberId: "m2",
            name: "Bob Smith",
            company: "Beta",
            missingFields: ["presentingCategory"],
          },
        ],
      },
    );

    expect(result.extras.roleCompletion).toEqual({ completed: 2, open: 3, total: 5 });
    expect(result.extras.missingDataAlerts).toEqual([
      {
        memberId: "m2",
        name: "Bob Smith",
        company: "Beta",
        missingFields: ["presentingCategory"],
      },
    ]);
    expect(result.extras.highlights).toEqual([
      "Jane Doe led referrals given with 6",
      "50% attendance rate across 2 members",
      "Rs. 1,000 TYFCB generated",
      "1 visitor invited",
      "3 121s completed",
    ]);
  });

  it("returns at least three factual highlights for an empty-activity meeting", () => {
    const result = aggregatePostMeetingReport("2026-05-14", []);

    expect(result.extras.highlights).toEqual([
      "0% attendance rate across 0 members",
      "0 referrals given",
      "0 referrals received",
    ]);
  });

  it("caps highlights at five strings", () => {
    const result = aggregatePostMeetingReport("2026-05-14", [
      {
        memberId: "m1",
        name: "Jane Doe",
        company: "Acme",
        attendanceStatus: "PRESENT",
        activity: {
          oneToOnes: 3,
          referralsGiven: 6,
          referralsReceived: 4,
          visitorsInvited: 2,
          revenueGenerated: 800,
        },
      },
    ]);

    expect(result.extras.highlights).toHaveLength(5);
  });
});
