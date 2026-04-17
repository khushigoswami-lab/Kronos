/**
 * Find the row(s) with the maximum `value`. Returns [] if top value is <= 0
 * (callers use this as a "skip if nobody has any" signal) or input is empty.
 * Ties: all tied rows are returned.
 */
export function topByMetric(rows) {
  if (rows.length === 0) return [];
  let max = 0;
  for (const r of rows) if (r.value > max) max = r.value;
  if (max <= 0) return [];
  return rows.filter((r) => r.value === max);
}
