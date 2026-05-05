// PALMS row aggregation: combine the parsed PALMS counts with any cached
// `slipsDraft` from a prior in-progress slip submit, deciding when PALMS has
// caught up to the slip and the cached draft should be dropped.
//
// Extracted from route.ts so the math is unit-testable in isolation.

import {
  computeNthMeetingDayOfMonth,
  type MeetingDay,
} from "@/lib/scoring/meeting-days";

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
  // ISO date string YYYY-MM-DD of the meeting this slip refers to.
  // Allows the date-aware "PALMS has caught up" check.
  meetingDate?: string | null;
  attendanceCount: number;
  totalMeetings: number;
  referralsGiven: number;
  referralsReceived: number;
  oneToOnes: number;
  ceus: number;
  visitorsInvited: number;
  tyfcbValue: number;
}

export interface AggregateOpts {
  reportMonth: string; // "YYYY-MM"
  meetingDay: MeetingDay;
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
 * Returns true when PALMS has finalized the meeting that `slipMeetingDate`
 * refers to. The check: the date of the Nth meeting-day of the month, where
 * N = palmsTotalMeetings, is on-or-after the slip's meetingDate.
 *
 * If slipMeetingDate is missing or palmsTotalMeetings is 0, returns false
 * (defaults to keeping the slip — it's safer to over-count for the live
 * current-week case than to lose pending data prematurely).
 */
export function palmsCoversSlipDate(opts: {
  reportMonth: string;
  palmsTotalMeetings: number;
  slipMeetingDate: string | null | undefined;
  meetingDay: MeetingDay;
}): boolean {
  if (!opts.slipMeetingDate || opts.palmsTotalMeetings <= 0) return false;
  const nthMeetingDate = computeNthMeetingDayOfMonth(
    opts.reportMonth,
    opts.palmsTotalMeetings,
    opts.meetingDay
  );
  if (!nthMeetingDate) return false;
  // Format using local-time getters (matches how we constructed the Date in
  // computeNthMeetingDayOfMonth). toISOString() would shift local-midnight
  // dates back to the previous UTC day in non-UTC timezones.
  const yyyy = nthMeetingDate.getFullYear();
  const mm = String(nthMeetingDate.getMonth() + 1).padStart(2, "0");
  const dd = String(nthMeetingDate.getDate()).padStart(2, "0");
  const nthIso = `${yyyy}-${mm}-${dd}`;
  return opts.slipMeetingDate <= nthIso;
}

/**
 * Aggregate one PALMS member row into the storable shape, layering an
 * optional in-progress slipsDraft on top only when PALMS has not yet
 * subsumed it.
 *
 * Detection rule (date-aware): drop slipsDraft when the PALMS report's
 * coverage (Nth meeting-day of the month, where N = totalMeetings) reaches
 * or passes the slip's `meetingDate`. Otherwise keep slipsDraft so live
 * current-week activity stays visible until the next PALMS lock.
 *
 * Medical (M) counts toward attendance — same as Late and Substitute. Only
 * Absent (A) is excluded from the numerator while still in the denominator.
 */
export function aggregatePalmsRow(
  palmsRow: PalmsRowCounts,
  prevPalmsBase: PalmsBase | null,
  slipsDraft: SlipsDraft | null,
  opts: AggregateOpts
): PalmsAggregateResult {
  // prevPalmsBase is no longer used in detection (date-based now), but we
  // keep the parameter so callers don't lose the prior-state context they
  // might want for telemetry/debugging.
  void prevPalmsBase;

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

  const slipsCovered = palmsCoversSlipDate({
    reportMonth: opts.reportMonth,
    palmsTotalMeetings: totalMeetings,
    slipMeetingDate: slipsDraft?.meetingDate ?? null,
    meetingDay: opts.meetingDay,
  });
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
