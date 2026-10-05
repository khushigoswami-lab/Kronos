/**
 * Slot-date helpers for the Speaker Rotation field (slide_61).
 *
 * Canonical storage format is `dd-MMM-yyyy` (e.g. "28-Apr-2026"). On read we
 * accept three shapes for backward-compat:
 *   - `dd-MMM-yyyy` — current canonical
 *   - `yyyy-mm-dd`  — emitted by C7 v1 HTML5 date picker
 *   - `dd-mm-yyyy`  — legacy free-text entries (Indian convention)
 *
 * These helpers are pure (no Date timezone surprises) — they parse strings as
 * calendar dates without locale conversion. The returned month abbreviation is
 * always title case (`Apr`, `Dec` …) regardless of input casing.
 */

const MONTH_NAMES = [
  "Jan", "Feb", "Mar", "Apr", "May", "Jun",
  "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
] as const;

const MONTH_INDEX: Record<string, number> = MONTH_NAMES.reduce(
  (acc, name, i) => {
    acc[name.toLowerCase()] = i + 1;
    return acc;
  },
  {} as Record<string, number>,
);

interface YMD {
  y: number;
  m: number; // 1-12
  d: number; // 1-31
}

/** Days-in-month with leap year handling. */
function daysInMonth(y: number, m: number): number {
  if (m === 2) {
    const leap = (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
    return leap ? 29 : 28;
  }
  if (m === 4 || m === 6 || m === 9 || m === 11) return 30;
  return 31;
}

function validYMD(y: number, m: number, d: number): boolean {
  if (!Number.isInteger(y) || !Number.isInteger(m) || !Number.isInteger(d)) return false;
  if (m < 1 || m > 12) return false;
  if (d < 1 || d > daysInMonth(y, m)) return false;
  if (y < 1900 || y > 9999) return false;
  return true;
}

/** Parse any of the three accepted formats into a calendar Y/M/D. */
function parse(input: string | null | undefined): YMD | null {
  if (input == null) return null;
  const s = String(input).trim();
  if (!s) return null;

  // yyyy-mm-dd or yyyy-m-d
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(s);
  if (m) {
    const y = Number(m[1]);
    const mo = Number(m[2]);
    const d = Number(m[3]);
    return validYMD(y, mo, d) ? { y, m: mo, d } : null;
  }

  // dd-MMM-yyyy (case insensitive). Also the free-typed forms "29 July 2026",
  // "5 Aug, 2026" and "29/Jul/2026": a spelled month with space, "-", "/" or "."
  // separators (the text input must never cut a typed date short).
  m = /^(\d{1,2})[\s\-/.]+([A-Za-z]{3,})[\s\-/.,]*(\d{4})$/.exec(s);
  if (m) {
    const d = Number(m[1]);
    const monKey = m[2].slice(0, 3).toLowerCase();
    const mo = MONTH_INDEX[monKey];
    const y = Number(m[3]);
    if (mo && validYMD(y, mo, d)) return { y, m: mo, d };
    return null;
  }

  // dd-mm-yyyy or d-m-yyyy (also "/" and "." separated)
  m = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/.exec(s);
  if (m) {
    const d = Number(m[1]);
    const mo = Number(m[2]);
    const y = Number(m[3]);
    return validYMD(y, mo, d) ? { y, m: mo, d } : null;
  }

  return null;
}

function pad2(n: number): string {
  return n < 10 ? `0${n}` : String(n);
}

/**
 * Normalise a date string (any accepted format) to canonical `dd-MMM-yyyy`.
 * Returns "" on empty input or unparseable garbage.
 */
export function toDdMmmYyyy(input: string | null | undefined): string {
  const ymd = parse(input);
  if (!ymd) return "";
  return `${pad2(ymd.d)}-${MONTH_NAMES[ymd.m - 1]}-${ymd.y}`;
}

/**
 * Convert any accepted format to `yyyy-mm-dd` so we can seed an
 * `<input type="date">` value. Returns "" on empty/unparseable input.
 */
export function toIsoDate(input: string | null | undefined): string {
  const ymd = parse(input);
  if (!ymd) return "";
  return `${ymd.y}-${pad2(ymd.m)}-${pad2(ymd.d)}`;
}

/**
 * True when the input is empty (date is optional in a slot) or matches one
 * of the three accepted formats with a real calendar date.
 */
export function isValidSlotDate(input: string | null | undefined): boolean {
  if (input == null) return true;
  const s = String(input).trim();
  if (!s) return true;
  return parse(s) !== null;
}
