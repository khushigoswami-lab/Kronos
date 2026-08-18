import type { MemberStatus } from "@prisma/client";

// ============================================================================
// drop-tracking — derives the droppedAt value from member status transitions.
//
// Drop-off tracking rules (per product decision):
//   - "Dropped" = the member left BNI → status INACTIVE. ON_LEAVE is NOT a
//     drop (the member is still part of the chapter).
//   - droppedAt is set the moment the status TRANSITIONS into INACTIVE from
//     any other status. Members created directly as INACTIVE (e.g. the
//     self-service signup flow, where INACTIVE means "not yet activated")
//     are NOT drops — no transition, no droppedAt.
//   - Re-activation (any status → ACTIVE) clears droppedAt.
//   - ON_LEAVE transitions leave droppedAt untouched.
//
// Return value: Date = set, null = clear, undefined = leave unchanged.
// ============================================================================

export function resolveDroppedAtTransition(params: {
  currentStatus: MemberStatus | null | undefined;
  nextStatus: MemberStatus | null | undefined;
  currentDroppedAt: Date | null | undefined;
}): Date | null | undefined {
  const { currentStatus, nextStatus, currentDroppedAt } = params;

  if (!nextStatus || nextStatus === currentStatus) {
    return undefined;
  }

  if (nextStatus === "INACTIVE") {
    return new Date();
  }

  if (nextStatus === "ACTIVE") {
    return currentDroppedAt ? null : undefined;
  }

  // ON_LEAVE — not a drop, keep existing value.
  return undefined;
}

/** Convenience: the droppedAt value to use when soft-deleting a member. */
export function droppedAtForSoftDelete(currentDroppedAt: Date | null | undefined): Date {
  return currentDroppedAt ?? new Date();
}
