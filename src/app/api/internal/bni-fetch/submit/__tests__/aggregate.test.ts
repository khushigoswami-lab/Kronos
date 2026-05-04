import { describe, it, expect } from "vitest";
import { aggregatePalmsRow, type PalmsBase, type SlipsDraft } from "../aggregate";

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

    const result = aggregatePalmsRow(row, null, null);

    expect(result.palmsBase.totalMeetings).toBe(6);
    expect(result.palmsBase.attendanceCount).toBe(5); // P+L+M+S = 2+1+1+1
    expect(result.finalTotalMeetings).toBe(6);
    expect(result.finalAttendanceCount).toBe(5);
    expect(result.finalAttendanceRate).toBeCloseTo((5 / 6) * 100, 5);
  });

  it("keeps slipsDraft when PALMS has not caught up (PALMS 2 -> 2, slipsDraft 1)", () => {
    const row = {
      ...baseRow,
      presentCount: 2,
      lateCount: 0,
      substituteCount: 0,
      medicalCount: 0,
      absentCount: 0,
    };
    const prevPalmsBase: PalmsBase = {
      attendanceCount: 2,
      totalMeetings: 2,
      referralsGiven: 4,
      referralsReceived: 4,
      oneToOnes: 3,
      ceus: 0,
      visitorsInvited: 0,
      tyfcbValue: 0,
    };
    const slipsDraft: SlipsDraft = {
      attendanceCount: 1,
      totalMeetings: 1,
      referralsGiven: 0,
      referralsReceived: 1,
      oneToOnes: 1,
      ceus: 0,
      visitorsInvited: 0,
      tyfcbValue: 0,
    };

    const result = aggregatePalmsRow(row, prevPalmsBase, slipsDraft);

    expect(result.slipsCovered).toBe(false);
    expect(result.effectiveSlipsDraft).toEqual(slipsDraft);
    expect(result.finalTotalMeetings).toBe(3); // 2 PALMS + 1 slips
    expect(result.finalAttendanceCount).toBe(3); // 2 PALMS + 1 slips
  });

  it("clears slipsDraft when PALMS catches up (PALMS 2 -> 3, slipsDraft 1)", () => {
    const row = {
      ...baseRow,
      presentCount: 3,
    };
    const prevPalmsBase: PalmsBase = {
      attendanceCount: 2,
      totalMeetings: 2,
      referralsGiven: 4,
      referralsReceived: 4,
      oneToOnes: 3,
      ceus: 0,
      visitorsInvited: 0,
      tyfcbValue: 0,
    };
    const slipsDraft: SlipsDraft = {
      attendanceCount: 1,
      totalMeetings: 1,
      referralsGiven: 0,
      referralsReceived: 1,
      oneToOnes: 1,
      ceus: 0,
      visitorsInvited: 0,
      tyfcbValue: 0,
    };

    const result = aggregatePalmsRow(row, prevPalmsBase, slipsDraft);

    expect(result.slipsCovered).toBe(true);
    expect(result.effectiveSlipsDraft).toBeNull();
    expect(result.finalTotalMeetings).toBe(3); // PALMS only
    expect(result.finalAttendanceCount).toBe(3);
  });

  it("clears slipsDraft on first PALMS submit when PALMS already covers slip (PALMS 5, prev null, slipsDraft 1)", () => {
    const row = { ...baseRow, presentCount: 5 };
    const slipsDraft: SlipsDraft = {
      attendanceCount: 1,
      totalMeetings: 1,
      referralsGiven: 0,
      referralsReceived: 0,
      oneToOnes: 0,
      ceus: 0,
      visitorsInvited: 0,
      tyfcbValue: 0,
    };

    const result = aggregatePalmsRow(row, null, slipsDraft);

    expect(result.slipsCovered).toBe(true);
    expect(result.effectiveSlipsDraft).toBeNull();
    expect(result.finalTotalMeetings).toBe(5);
  });

  it("keeps slipsDraft when no prior PALMS but new PALMS has 0 meetings (start of month)", () => {
    const row = { ...baseRow };
    const slipsDraft: SlipsDraft = {
      attendanceCount: 1,
      totalMeetings: 1,
      referralsGiven: 0,
      referralsReceived: 0,
      oneToOnes: 0,
      ceus: 0,
      visitorsInvited: 0,
      tyfcbValue: 0,
    };

    const result = aggregatePalmsRow(row, null, slipsDraft);

    expect(result.slipsCovered).toBe(false); // 0 < 0 + 1
    expect(result.effectiveSlipsDraft).toEqual(slipsDraft);
    expect(result.finalTotalMeetings).toBe(1);
  });

  it("aggregates referrals (inside + outside) and 1-2-1 / CEU / visitors / TYFCB through palmsBase", () => {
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

    const result = aggregatePalmsRow(row, null, null);

    expect(result.palmsBase.referralsGiven).toBe(12);
    expect(result.palmsBase.referralsReceived).toBe(5);
    expect(result.palmsBase.oneToOnes).toBe(8);
    expect(result.palmsBase.ceus).toBe(1.5);
    expect(result.palmsBase.visitorsInvited).toBe(2);
    expect(result.palmsBase.tyfcbValue).toBe(100000);
  });
});
