import { describe, it, expect } from "vitest";
import {
  aggregatePalmsRow,
  palmsCoversSlipDate,
  type PalmsBase,
  type SlipsDraft,
} from "../aggregate";

const baseRow = {
  presentCount: 0,
  absentCount: 0,
  lateCount: 0,
  medicalCount: 0,
  substituteCount: 0,
  referralsGivenInside: 0,
  referralsGivenOutside: 0,
  referralsReceivedInside: 0,
  referralsReceivedOutside: 0,
  oneToOnes: 0,
  ceus: 0,
  visitors: 0,
  tyfcbValue: 0,
};

const optsWedMay = { reportMonth: "2026-05", meetingDay: "WEDNESDAY" as const };
const optsWedApr = { reportMonth: "2026-04", meetingDay: "WEDNESDAY" as const };

describe("aggregatePalmsRow()", () => {
  it("counts Medical as attended (P/L/M/S all count, only A is missed)", () => {
    const row = {
      ...baseRow,
      presentCount: 2,
      absentCount: 1,
      lateCount: 1,
      medicalCount: 1,
      substituteCount: 1,
    };

    const result = aggregatePalmsRow(row, null, null, optsWedMay);

    expect(result.palmsBase.totalMeetings).toBe(6);
    expect(result.palmsBase.attendanceCount).toBe(5); // P+L+M+S = 2+1+1+1
    expect(result.finalTotalMeetings).toBe(6);
    expect(result.finalAttendanceCount).toBe(5);
    expect(result.finalAttendanceRate).toBeCloseTo((5 / 6) * 100, 5);
  });

  it("keeps slipsDraft when PALMS hasn't reached the slip's meeting date (Wed before lock)", () => {
    // It's Wed evening May 6: PALMS still 0, slip filed for May 6.
    const row = { ...baseRow, presentCount: 0 };
    const slipsDraft: SlipsDraft = {
      meetingDate: "2026-05-06",
      attendanceCount: 1,
      totalMeetings: 1,
      referralsGiven: 0,
      referralsReceived: 1,
      oneToOnes: 1,
      ceus: 0,
      visitorsInvited: 0,
      tyfcbValue: 0,
    };

    const result = aggregatePalmsRow(row, null, slipsDraft, optsWedMay);

    expect(result.slipsCovered).toBe(false);
    expect(result.effectiveSlipsDraft).toEqual(slipsDraft);
    expect(result.finalTotalMeetings).toBe(1);
    expect(result.finalAttendanceCount).toBe(1);
  });

  it("clears slipsDraft when PALMS has locked the slip's meeting (Wed late night, palms=1, slip=May 6)", () => {
    const row = { ...baseRow, presentCount: 1 }; // PALMS now reports May 6 meeting
    const slipsDraft: SlipsDraft = {
      meetingDate: "2026-05-06",
      attendanceCount: 1,
      totalMeetings: 1,
      referralsGiven: 0,
      referralsReceived: 1,
      oneToOnes: 1,
      ceus: 0,
      visitorsInvited: 0,
      tyfcbValue: 0,
    };

    const result = aggregatePalmsRow(row, null, slipsDraft, optsWedMay);

    expect(result.slipsCovered).toBe(true);
    expect(result.effectiveSlipsDraft).toBeNull();
    expect(result.finalTotalMeetings).toBe(1); // PALMS only
    expect(result.finalAttendanceCount).toBe(1);
  });

  it("clears slipsDraft on historic re-import (full April PALMS=5, slip=Apr 29)", () => {
    const row = { ...baseRow, presentCount: 5 }; // PALMS reports all 5 April Wednesdays
    const slipsDraft: SlipsDraft = {
      meetingDate: "2026-04-29",
      attendanceCount: 1,
      totalMeetings: 1,
      referralsGiven: 0,
      referralsReceived: 0,
      oneToOnes: 1,
      ceus: 0,
      visitorsInvited: 0,
      tyfcbValue: 0,
    };

    const result = aggregatePalmsRow(row, null, slipsDraft, optsWedApr);

    expect(result.slipsCovered).toBe(true);
    expect(result.effectiveSlipsDraft).toBeNull();
    expect(result.finalTotalMeetings).toBe(5);
    expect(result.finalAttendanceCount).toBe(5);
  });

  it("keeps slipsDraft when slip is for a future week (slip=May 13, PALMS only covers May 6)", () => {
    const row = { ...baseRow, presentCount: 1 }; // PALMS covers May 6 only
    const slipsDraft: SlipsDraft = {
      meetingDate: "2026-05-13",
      attendanceCount: 1,
      totalMeetings: 1,
      referralsGiven: 0,
      referralsReceived: 0,
      oneToOnes: 0,
      ceus: 0,
      visitorsInvited: 0,
      tyfcbValue: 0,
    };

    const result = aggregatePalmsRow(row, null, slipsDraft, optsWedMay);

    expect(result.slipsCovered).toBe(false);
    expect(result.effectiveSlipsDraft).toEqual(slipsDraft);
    expect(result.finalTotalMeetings).toBe(2); // 1 PALMS + 1 slip (future)
  });

  it("keeps slipsDraft when meetingDate is missing/null (defensive default)", () => {
    const row = { ...baseRow, presentCount: 5 };
    const slipsDraft: SlipsDraft = {
      meetingDate: null,
      attendanceCount: 1,
      totalMeetings: 1,
      referralsGiven: 0,
      referralsReceived: 0,
      oneToOnes: 0,
      ceus: 0,
      visitorsInvited: 0,
      tyfcbValue: 0,
    };

    const result = aggregatePalmsRow(row, null, slipsDraft, optsWedApr);

    // Without a date, we can't prove PALMS has covered it. Keep the slip.
    expect(result.slipsCovered).toBe(false);
    expect(result.effectiveSlipsDraft).toEqual(slipsDraft);
  });

  it("no-op when no slipsDraft and PALMS has data", () => {
    const row = { ...baseRow, presentCount: 5 };
    const result = aggregatePalmsRow(row, null, null, optsWedApr);

    expect(result.slipsCovered).toBe(false); // nothing to cover; rule doesn't fire
    expect(result.effectiveSlipsDraft).toBeNull();
    expect(result.finalTotalMeetings).toBe(5);
    expect(result.finalAttendanceCount).toBe(5);
  });

  it("aggregates referrals/1-2-1/CEU/visitors/TYFCB through palmsBase correctly", () => {
    const row = {
      ...baseRow,
      presentCount: 4,
      referralsGivenInside: 5,
      referralsGivenOutside: 7,
      referralsReceivedInside: 2,
      referralsReceivedOutside: 3,
      oneToOnes: 8,
      ceus: 1.5,
      visitors: 2,
      tyfcbValue: 100000,
    };

    const result = aggregatePalmsRow(row, null, null, optsWedApr);

    expect(result.palmsBase.referralsGiven).toBe(12);
    expect(result.palmsBase.referralsReceived).toBe(5);
    expect(result.palmsBase.oneToOnes).toBe(8);
    expect(result.palmsBase.ceus).toBe(1.5);
    expect(result.palmsBase.visitorsInvited).toBe(2);
    expect(result.palmsBase.tyfcbValue).toBe(100000);
  });

  it("ignores prevPalmsBase parameter (kept for caller-context only)", () => {
    const row = { ...baseRow, presentCount: 1 };
    const prevPalmsBase: PalmsBase = {
      attendanceCount: 99,
      totalMeetings: 99,
      referralsGiven: 99,
      referralsReceived: 99,
      oneToOnes: 99,
      ceus: 99,
      visitorsInvited: 99,
      tyfcbValue: 99,
    };
    const result = aggregatePalmsRow(row, prevPalmsBase, null, optsWedMay);
    expect(result.palmsBase.totalMeetings).toBe(1); // not 99
  });
});

describe("palmsCoversSlipDate()", () => {
  it("false when slipMeetingDate is missing", () => {
    expect(
      palmsCoversSlipDate({
        reportMonth: "2026-05",
        palmsTotalMeetings: 5,
        slipMeetingDate: null,
        meetingDay: "WEDNESDAY",
      })
    ).toBe(false);
  });

  it("false when palmsTotalMeetings is 0", () => {
    expect(
      palmsCoversSlipDate({
        reportMonth: "2026-05",
        palmsTotalMeetings: 0,
        slipMeetingDate: "2026-05-06",
        meetingDay: "WEDNESDAY",
      })
    ).toBe(false);
  });

  it("true when palms has reached the slip's Wed (palmsTotal=1, slip=May 6 = 1st Wed)", () => {
    expect(
      palmsCoversSlipDate({
        reportMonth: "2026-05",
        palmsTotalMeetings: 1,
        slipMeetingDate: "2026-05-06",
        meetingDay: "WEDNESDAY",
      })
    ).toBe(true);
  });

  it("false when palms hasn't reached the slip's Wed (palmsTotal=1, slip=May 13 = 2nd Wed)", () => {
    expect(
      palmsCoversSlipDate({
        reportMonth: "2026-05",
        palmsTotalMeetings: 1,
        slipMeetingDate: "2026-05-13",
        meetingDay: "WEDNESDAY",
      })
    ).toBe(false);
  });

  it("true when palms covers a later Wed (palmsTotal=3, slip=May 6 = 1st Wed)", () => {
    expect(
      palmsCoversSlipDate({
        reportMonth: "2026-05",
        palmsTotalMeetings: 3,
        slipMeetingDate: "2026-05-06",
        meetingDay: "WEDNESDAY",
      })
    ).toBe(true);
  });

  it("false when palmsTotalMeetings exceeds available Wednesdays (e.g. 6 in May which has 4)", () => {
    // May 2026 has 4 Wednesdays (6, 13, 20, 27). Asking for the 6th returns null → false.
    expect(
      palmsCoversSlipDate({
        reportMonth: "2026-05",
        palmsTotalMeetings: 6,
        slipMeetingDate: "2026-05-27",
        meetingDay: "WEDNESDAY",
      })
    ).toBe(false);
  });
});
