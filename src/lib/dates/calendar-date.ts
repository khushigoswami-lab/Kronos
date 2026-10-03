/** Parse an exact YYYY-MM-DD calendar day as UTC midnight, or reject it. */
export function parseCalendarDate(value: string): Date | null {
  if (value.length !== 10 || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const year = Number(value.slice(0, 4));
  const month = Number(value.slice(5, 7));
  const day = Number(value.slice(8, 10));
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;

  // setUTCFullYear preserves years 0000-0099 (Date.UTC remaps them to 1900s).
  // Reject any normalized calendar parts rather than silently changing a day.
  const date = new Date(0);
  date.setUTCFullYear(year, month - 1, day);
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) return null;
  return date;
}
