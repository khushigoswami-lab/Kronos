export type PeriodKind = "past" | "current" | "future";

export interface PeriodEntry {
  /** End-month or target month of the scoring window, YYYY-MM. */
  endMonth: string;
  kind: PeriodKind;
  /** Explicit tenure label, e.g. "Oct '26 – Mar '27". If omitted, falls back to formatPeriodRange. */
  label?: string;
  /** True if this entry should be disabled in the dropdown (e.g. no data). */
  disabled?: boolean;
}

/**
 * A six-month traffic-light reporting window. Unlike billing tenures, these
 * entries roll one month at a time around the chapter's in-progress month.
 */
export interface RollingTrafficPeriodEntry extends PeriodEntry {
  startMonth: string;
  label: string;
}

export interface ResolvedRollingTrafficPeriod {
  startMonth: string;
  endMonth: string;
  kind: PeriodKind;
  /** True only when a supplied request was not one of the current three windows. */
  wasReset: boolean;
}

export function addMonths(endMonth: string, delta: number): string {
  const [y, m] = endMonth.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + delta, 1));
  return `${d.getUTCFullYear()}-${(d.getUTCMonth() + 1).toString().padStart(2, "0")}`;
}

const MONTH_SHORT = [
  "Jan", "Feb", "Mar", "Apr", "May", "Jun",
  "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
];

export function formatYearMonthShort(endMonth: string): string {
  const [y, m] = endMonth.split("-").map(Number);
  return `${MONTH_SHORT[m - 1]} '${(y % 100).toString().padStart(2, "0")}`;
}

/** Format the full 6-month window as a human range, e.g. "Dec '25 – May '26". */
export function formatPeriodRange(endMonth: string): string {
  const start = addMonths(endMonth, -5);
  return `${formatYearMonthShort(start)} – ${formatYearMonthShort(endMonth)}`;
}

/**
 * Build the traffic-light reporting choices around the chapter's current
 * business-clock month. These are intentionally independent from the fixed
 * BNI billing tenures below: each end month moves the six-month window by one.
 */
export function buildRollingTrafficPeriodEntries(
  currentEndMonth: string,
  options: { pastDisabled?: boolean; currentDisabled?: boolean } = {},
): RollingTrafficPeriodEntry[] {
  const makeEntry = (
    endMonth: string,
    kind: PeriodKind,
    disabled?: boolean,
  ): RollingTrafficPeriodEntry => ({
    startMonth: addMonths(endMonth, -5),
    endMonth,
    kind,
    label: formatPeriodRange(endMonth),
    disabled,
  });

  return [
    makeEntry(addMonths(currentEndMonth, -1), "past", options.pastDisabled),
    makeEntry(currentEndMonth, "current", options.currentDisabled),
    makeEntry(addMonths(currentEndMonth, 1), "future"),
  ];
}

/**
 * Resolve a URL/UI end-month against the three traffic windows currently
 * available to a chapter. An absent value means the In progress default;
 * supplied malformed or stale values reset visibly to that same default.
 */
export function resolveRollingTrafficPeriod(
  requestedEndMonth: string | null | undefined,
  currentEndMonth: string,
): ResolvedRollingTrafficPeriod {
  const entries = buildRollingTrafficPeriodEntries(currentEndMonth);
  const current = entries[1];
  const selected = requestedEndMonth
    ? entries.find((entry) => entry.endMonth === requestedEndMonth)
    : undefined;

  if (selected) {
    return {
      startMonth: selected.startMonth,
      endMonth: selected.endMonth,
      kind: selected.kind,
      wasReset: false,
    };
  }

  return {
    startMonth: current.startMonth,
    endMonth: current.endMonth,
    kind: current.kind,
    wasReset: requestedEndMonth !== undefined && requestedEndMonth !== null,
  };
}

/**
 * Returns the BNI 6-month Tenure for any given YYYY-MM month:
 * - Term 1: April to September (e.g. 2026-04 to 2026-09)
 * - Term 2: October to March (e.g. 2026-10 to 2027-03)
 */
export function getBniTenureRange(monthStr: string): {
  startMonth: string;
  endMonth: string;
  label: string;
  isSecondHalf: boolean;
} {
  const [yearStr, mStr] = monthStr.split("-");
  const year = parseInt(yearStr, 10);
  const m = parseInt(mStr, 10);

  // Month 4–9: Apr–Sep tenure
  if (m >= 4 && m <= 9) {
    const y2 = String(year).slice(2);
    return {
      startMonth: `${year}-04`,
      endMonth: `${year}-09`,
      label: `Apr '${y2} – Sep '${y2}`,
      isSecondHalf: false,
    };
  }

  // Month 10–12 or 1–3: Oct–Mar tenure
  const startYear = m <= 3 ? year - 1 : year;
  const endYear = startYear + 1;
  const sy2 = String(startYear).slice(2);
  const ey2 = String(endYear).slice(2);

  return {
    startMonth: `${startYear}-10`,
    endMonth: `${endYear}-03`,
    label: `Oct '${sy2} – Mar '${ey2}`,
    isSecondHalf: true,
  };
}

/**
 * Build 6-month tenure entries (Past Tenure, Current In-Progress Tenure, Next Projected Tenure).
 * E.g., for October 2026:
 * - Past: "Apr '26 – Sep '26" (anchored to 2026-09 score)
 * - Current: "Oct '26 – Mar '27" (anchored to 2026-10 in-progress score)
 * - Future: "Apr '27 – Sep '27"
 */
export function buildTenurePeriodEntries(
  currentMonth: string,
  options: { pastDisabled?: boolean; currentDisabled?: boolean } = {},
): PeriodEntry[] {
  const tenure = getBniTenureRange(currentMonth);

  if (tenure.isSecondHalf) {
    const [startYear] = tenure.startMonth.split("-");
    const pastEndMonth = `${startYear}-09`;
    const pastTenure = getBniTenureRange(pastEndMonth);

    const nextStartMonth = `${parseInt(startYear, 10) + 1}-04`;
    const nextTenure = getBniTenureRange(nextStartMonth);

    return [
      {
        endMonth: pastEndMonth,
        kind: "past",
        label: pastTenure.label,
        disabled: options.pastDisabled,
      },
      {
        endMonth: currentMonth,
        kind: "current",
        label: tenure.label,
        disabled: options.currentDisabled,
      },
      {
        endMonth: nextStartMonth,
        kind: "future",
        label: nextTenure.label,
      },
    ];
  } else {
    const [year] = tenure.startMonth.split("-");
    const pastEndMonth = `${parseInt(year, 10)}-03`;
    const pastTenure = getBniTenureRange(pastEndMonth);

    const nextStartMonth = `${year}-10`;
    const nextTenure = getBniTenureRange(nextStartMonth);

    return [
      {
        endMonth: pastEndMonth,
        kind: "past",
        label: pastTenure.label,
        disabled: options.pastDisabled,
      },
      {
        endMonth: currentMonth,
        kind: "current",
        label: tenure.label,
        disabled: options.currentDisabled,
      },
      {
        endMonth: nextStartMonth,
        kind: "future",
        label: nextTenure.label,
      },
    ];
  }
}

/**
 * Build the canonical 3-entry list given the in-progress end-month.
 */
export function buildPeriodEntries(
  currentEndMonth: string,
  options: { pastDisabled?: boolean; currentDisabled?: boolean } = {},
): PeriodEntry[] {
  return [
    { endMonth: addMonths(currentEndMonth, -1), kind: "past", disabled: options.pastDisabled },
    { endMonth: currentEndMonth, kind: "current", disabled: options.currentDisabled },
    { endMonth: addMonths(currentEndMonth, 1), kind: "future" },
  ];
}

