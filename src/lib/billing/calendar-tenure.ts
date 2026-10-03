export const FIXED_HALF_YEAR_ACTUAL_DAYS = "FIXED_HALF_YEAR_ACTUAL_DAYS" as const;

export type CalendarTenure = {
  policy: typeof FIXED_HALF_YEAR_ACTUAL_DAYS;
  /** ISO calendar date in Asia/Kolkata, inclusive. */
  startDate: string;
  /** ISO calendar date in Asia/Kolkata, exclusive. */
  endExclusiveDate: string;
  tenureDays: number;
  /** Includes the purchase/effective-start day and excludes endExclusiveDate. */
  remainingDays: number;
};

type CalendarDate = { year: number; month: number; day: number };

const IST = "Asia/Kolkata";

function formatDate({ year, month, day }: CalendarDate): string {
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

function datePartsInIst(at: Date): CalendarDate {
  if (Number.isNaN(at.getTime())) throw new TypeError("at must be a valid Date");
  const values = new Intl.DateTimeFormat("en-US", {
    timeZone: IST,
    calendar: "gregory",
    numberingSystem: "latn",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(at);
  const value = (type: Intl.DateTimeFormatPartTypes) => {
    const part = values.find((candidate) => candidate.type === type)?.value;
    if (!part) throw new TypeError(`could not resolve IST ${type}`);
    return Number(part);
  };
  return { year: value("year"), month: value("month"), day: value("day") };
}

function utcDayNumber(date: CalendarDate): number {
  return Math.floor(Date.UTC(date.year, date.month - 1, date.day) / 86_400_000);
}

function nextCalendarDay(date: CalendarDate): CalendarDate {
  const next = new Date(Date.UTC(date.year, date.month - 1, date.day + 1));
  return { year: next.getUTCFullYear(), month: next.getUTCMonth() + 1, day: next.getUTCDate() };
}

function istMidnightUtc(date: CalendarDate): Date {
  // Asia/Kolkata has no DST. Constructing from a calendar date avoids the
  // host timezone and represents 00:00 IST exactly.
  return new Date(Date.UTC(date.year, date.month - 1, date.day, -5, -30));
}

/**
 * Return the fixed Apr–Sep or Oct–Mar business tenure containing `at`.
 * All calendar arithmetic uses Asia/Kolkata; the returned dates are calendar
 * values so they never shift when a caller serializes them in another zone.
 */
export function getCalendarTenure(at: Date): CalendarTenure {
  const purchaseDate = datePartsInIst(at);
  const { year, month } = purchaseDate;
  const start = month >= 4 && month <= 9
    ? { year, month: 4, day: 1 }
    : month >= 10
      ? { year, month: 10, day: 1 }
      : { year: year - 1, month: 10, day: 1 };
  const endExclusive = start.month === 4
    ? { year: start.year, month: 10, day: 1 }
    : { year: start.year + 1, month: 4, day: 1 };
  const tenureDays = utcDayNumber(endExclusive) - utcDayNumber(start);
  const remainingDays = utcDayNumber(endExclusive) - utcDayNumber(purchaseDate);

  return {
    policy: FIXED_HALF_YEAR_ACTUAL_DAYS,
    startDate: formatDate(start),
    endExclusiveDate: formatDate(endExclusive),
    tenureDays,
    remainingDays,
  };
}

function asNonNegativeInteger(value: number, name: string): bigint {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new TypeError(`${name} must be a non-negative safe integer`);
  }
  return BigInt(value);
}

/** Rational integer-paise HALF_UP; never uses floating point currency math. */
export function prorateTenurePaise(
  fullTenurePaise: number,
  remainingDays: number,
  tenureDays: number,
): number {
  const full = asNonNegativeInteger(fullTenurePaise, "fullTenurePaise");
  const remaining = asNonNegativeInteger(remainingDays, "remainingDays");
  const tenure = asNonNegativeInteger(tenureDays, "tenureDays");
  if (tenure === BigInt(0)) throw new RangeError("tenureDays must be greater than zero");
  if (remaining > tenure) throw new RangeError("remainingDays cannot exceed tenureDays");

  // floor((2*numerator + denominator) / (2*denominator)) is HALF_UP for
  // non-negative rational numbers, including odd denominators.
  const two = BigInt(2);
  const result = (two * full * remaining + tenure) / (two * tenure);
  if (result > BigInt(Number.MAX_SAFE_INTEGER)) {
    throw new RangeError("prorated paise exceeds Number.MAX_SAFE_INTEGER");
  }
  return Number(result);
}

/** The quote cannot cross either its 30 minute maximum or the next IST date. */
export function getCheckoutQuoteExpiry(at: Date): Date {
  if (Number.isNaN(at.getTime())) throw new TypeError("at must be a valid Date");
  const thirtyMinutes = new Date(at.getTime() + 30 * 60 * 1000);
  const nextMidnight = istMidnightUtc(nextCalendarDay(datePartsInIst(at)));
  return thirtyMinutes.getTime() <= nextMidnight.getTime() ? thirtyMinutes : nextMidnight;
}
