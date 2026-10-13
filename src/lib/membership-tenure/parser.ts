/** Parse only the cumulative length field; malformed input is never zero. */
export function parseMembershipTenure(value: string):
  | { ok: true; months: number }
  | { ok: false; reason: string } {
  const text = value.trim();
  const years = /^(\d+) years?(?:\s+(?:(\d+) months?|\((\d+) months?\)))?$/i.exec(text);
  const monthsOnly = /^(\d+) months?$/i.exec(text);
  if (!years && !monthsOnly) return { ok: false, reason: "Malformed cumulative length" };
  const months = years
    ? 12 * Number(years[1]) + Number(years[2] ?? years[3] ?? 0)
    : Number(monthsOnly![1]);
  if (!Number.isSafeInteger(months) || months > 2147483647) {
    return { ok: false, reason: "Cumulative length exceeds PostgreSQL Int range" };
  }
  return { ok: true, months };
}
