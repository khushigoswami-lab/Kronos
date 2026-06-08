export type PeriodKind = "past" | "current" | "future";

export interface PeriodEntry {
  /** End-month of the rolling 6-month window, YYYY-MM. */
  endMonth: string;
  kind: PeriodKind;
  /** True if this entry should be disabled in the dropdown (e.g. no data). */
  disabled?: boolean;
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
