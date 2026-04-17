/**
 * Filter a flat list of monthly GREEN score rows down to the members whose
 * GREEN streak length equals `requiredCount`. Returns them sorted by their
 * highest totalScore across the window, descending.
 *
 * Caller is responsible for sourcing rows: one row per (member, month) where
 * colorStatus === 'GREEN' within the target month window. This function
 * makes no DB calls.
 */
export function filterConsecutiveGreenMembers(rows, requiredCount) {
  if (requiredCount <= 0) return [];
  const counts = new Map();
  for (const r of rows) {
    const entry = counts.get(r.memberId) ?? { count: 0, maxScore: 0, member: r.member };
    entry.count += 1;
    if (r.totalScore > entry.maxScore) entry.maxScore = r.totalScore;
    counts.set(r.memberId, entry);
  }
  const out = [];
  for (const [memberId, v] of counts.entries()) {
    if (v.count === requiredCount) {
      out.push({ memberId, member: v.member, maxScore: v.maxScore });
    }
  }
  out.sort((a, b) => b.maxScore - a.maxScore);
  return out;
}
