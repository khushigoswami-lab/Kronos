import { MEMBER_BANDS } from "@/lib/validations/member-bands";

export const DEFAULT_TENURE_MONTHS = 6;

/**
 * Prorated band-upgrade charge for one module:
 * (newUpper − oldUpper) × pricePerMemberPerTenure × (monthsRemaining / tenureMonths)
 */
export function bandUpgradeDelta(
  oldUpperBound: number,
  newUpperBound: number,
  pricePerMemberPerTenure: number,
  monthsRemaining: number,
  tenureMonths: number = DEFAULT_TENURE_MONTHS,
): number {
  const deltaMembers = Math.max(0, newUpperBound - oldUpperBound);
  if (deltaMembers === 0 || pricePerMemberPerTenure <= 0 || tenureMonths <= 0) {
    return 0;
  }
  const fraction = Math.min(1, Math.max(0, monthsRemaining / tenureMonths));
  return Math.round(deltaMembers * pricePerMemberPerTenure * fraction);
}

/** Approximate calendar months left until renewal (capped to tenure). */
export function monthsRemainingUntil(
  renewalDate: Date | null | undefined,
  now: Date = new Date(),
  tenureMonths: number = DEFAULT_TENURE_MONTHS,
): number {
  if (!renewalDate) return tenureMonths;
  const ms = renewalDate.getTime() - now.getTime();
  if (ms <= 0) return tenureMonths;
  const avgMonthMs = (365.25 / 12) * 24 * 60 * 60 * 1000;
  const months = ms / avgMonthMs;
  return Math.min(tenureMonths, Math.max(0, months));
}

/** Smallest member band whose upper bound covers activeCount. */
export function recommendMemberBandForCount(activeCount: number) {
  const fit = MEMBER_BANDS.find((b) => b.upperBound >= activeCount);
  return fit ?? MEMBER_BANDS[MEMBER_BANDS.length - 1];
}

/**
 * Overflow checkout must unlock the chapter: never accept a band below
 * the smallest band that covers current active headcount.
 */
export function resolveSeatUpgradeBandId(
  requestedBandId: string,
  activeMemberCount: number,
): string {
  const recommended = recommendMemberBandForCount(activeMemberCount);
  const requested = MEMBER_BANDS.find((b) => b.id === requestedBandId);
  if (!requested) return recommended.id;
  return requested.upperBound >= recommended.upperBound
    ? requestedBandId
    : recommended.id;
}
