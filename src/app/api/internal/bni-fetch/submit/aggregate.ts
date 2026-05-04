// PALMS row aggregation: combine the parsed PALMS counts with any cached
// `slipsDraft` from a prior in-progress slip submit, deciding when PALMS has
// caught up to the slip and the cached draft should be dropped.
//
// Extracted from route.ts so the math is unit-testable in isolation.

export interface PalmsRowCounts {
  presentCount: number;
  absentCount: number;
  lateCount: number;
  medicalCount: number;
  substituteCount: number;
  referralsGivenInside: number;
  referralsGivenOutside: number;
  referralsReceivedInside: number;
  referralsReceivedOutside: number;
  oneToOnes: number;
  ceus: number;
  visitors: number;
  tyfcbValue: number;
}

export interface PalmsBase {
  attendanceCount: number;
  totalMeetings: number;
  referralsGiven: number;
  referralsReceived: number;
  oneToOnes: number;
  ceus: number;
  visitorsInvited: number;
  tyfcbValue: number;
}

export interface SlipsDraft {
  attendanceCount: number;
  totalMeetings: number;
  referralsGiven: number;
  referralsReceived: number;
  oneToOnes: number;
  ceus: number;
  visitorsInvited: number;
  tyfcbValue: number;
}

export interface PalmsAggregateResult {
  palmsBase: PalmsBase;
  effectiveSlipsDraft: SlipsDraft | null;
  // True when the new PALMS report already covers the meeting that
  // `slipsDraft` was tracking — caller should drop slipsDraft from rawRowData.
  slipsCovered: boolean;
  finalAttendanceCount: number;
  finalTotalMeetings: number;
  finalAttendanceRate: number;
}

/**
 * Aggregate one PALMS member row into the storable shape, layering an
 * optional in-progress slipsDraft on top only when PALMS has not yet
 * subsumed it.
 *
 * Detection rule: if `newPalmsBase.totalMeetings >= prevPalmsBase.totalMeetings + slipsDraft.totalMeetings`,
 * PALMS has now finalised the meeting that slipsDraft was draft-tracking
 * (typical case: meeting-day lock between 9 AM and 9 PM). Drop slipsDraft so
 * we don't double-count attendance, 1-2-1, refs, CEUs, visitors, TYFCB.
 *
 * Medical (M) counts toward attendance — same as Late and Substitute. Only
 * Absent (A) is excluded from the numerator while still in the denominator.
 */
export function aggregatePalmsRow(
  palmsRow: PalmsRowCounts,
  prevPalmsBase: PalmsBase | null,
  slipsDraft: SlipsDraft | null
): PalmsAggregateResult {
  const totalMeetings =
    palmsRow.presentCount +
    palmsRow.absentCount +
    palmsRow.lateCount +
    palmsRow.medicalCount +
    palmsRow.substituteCount;

  const attendedMeetings =
    palmsRow.presentCount +
    palmsRow.lateCount +
    palmsRow.medicalCount +
    palmsRow.substituteCount;

  const palmsBase: PalmsBase = {
    attendanceCount: attendedMeetings,
    totalMeetings,
    referralsGiven:
      palmsRow.referralsGivenInside + palmsRow.referralsGivenOutside,
    referralsReceived:
      palmsRow.referralsReceivedInside + palmsRow.referralsReceivedOutside,
    oneToOnes: palmsRow.oneToOnes,
    ceus: palmsRow.ceus,
    visitorsInvited: palmsRow.visitors,
    tyfcbValue: palmsRow.tyfcbValue,
  };

  const prevTotal = prevPalmsBase?.totalMeetings ?? 0;
  const slipsTotal = slipsDraft?.totalMeetings ?? 0;
  const slipsCovered = totalMeetings >= prevTotal + slipsTotal;
  const effectiveSlipsDraft = slipsCovered ? null : slipsDraft;

  const finalAttendanceCount =
    attendedMeetings + (effectiveSlipsDraft?.attendanceCount ?? 0);
  const finalTotalMeetings =
    totalMeetings + (effectiveSlipsDraft?.totalMeetings ?? 0);
  const finalAttendanceRate =
    finalTotalMeetings > 0
      ? (finalAttendanceCount / finalTotalMeetings) * 100
      : 0;

  return {
    palmsBase,
    effectiveSlipsDraft,
    slipsCovered,
    finalAttendanceCount,
    finalTotalMeetings,
    finalAttendanceRate,
  };
}
