/**
 * Normalizes a seating avoidance pair so the lexicographically smaller
 * member id is always stored as memberAId. This ensures (A, B) and (B, A)
 * produce the same canonical pair, matching the
 * @@unique([chapterId, memberAId, memberBId]) DB constraint.
 */
export function normalizePair(
  memberAId: string,
  memberBId: string
): { memberAId: string; memberBId: string } {
  if (memberAId <= memberBId) {
    return { memberAId, memberBId };
  }
  return { memberAId: memberBId, memberBId: memberAId };
}

/**
 * Alias for normalizePair — used by the avoidance-pairs API route.
 */
export const normalizePairIds = normalizePair;
