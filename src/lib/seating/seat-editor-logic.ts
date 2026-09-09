/**
 * Pure, side-effect-free helpers for the per-seat assignment editor.
 * All functions return new arrays — no mutation.
 */

import type { ResolvedAssignment } from "@/types/seating";

type MemberStub = { id: string; firstName: string; lastName: string };

/**
 * Assign `memberId` to `seatNumber`.
 * Sets assignmentType to "FREE", nulls role, preserves isVisitorAnchor.
 * If the seat is not found, returns the original array unchanged.
 */
export function applyAssign(
  assignments: ResolvedAssignment[],
  seatNumber: number,
  memberId: string,
  memberPool: MemberStub[],
): ResolvedAssignment[] {
  const target = assignments.find((a) => a.seatNumber === seatNumber);
  if (
    !target ||
    target.assignmentType === "ROLE_LOCKED" ||
    target.assignmentType === "PERSON_LOCKED"
  ) {
    return assignments;
  }

  const member = memberPool.find((m) => m.id === memberId) ?? null;

  return assignments.map((a) => {
    if (a.seatNumber !== seatNumber) return a;

    return {
      ...a,
      assignmentType: "FREE" as const,
      member: member
        ? { id: member.id, firstName: member.firstName, lastName: member.lastName }
        : null,
      role: null,
    };
  });
}

/**
 * Clear the assignment at `seatNumber`.
 * Sets assignmentType to "EMPTY", nulls member and role, preserves isVisitorAnchor.
 * If the seat is PERSON_LOCKED or ROLE_LOCKED, it cannot be cleared without unlocking first.
 */
export function applyClear(
  assignments: ResolvedAssignment[],
  seatNumber: number,
): ResolvedAssignment[] {
  const target = assignments.find((a) => a.seatNumber === seatNumber);
  if (
    !target ||
    target.assignmentType === "ROLE_LOCKED" ||
    target.assignmentType === "PERSON_LOCKED"
  ) {
    return assignments;
  }

  return assignments.map((a) => {
    if (a.seatNumber !== seatNumber) return a;
    return {
      ...a,
      assignmentType: "EMPTY" as const,
      member: null,
      role: null,
    };
  });
}

/**
 * Returns the IDs of all members currently assigned to a seat.
 */
export function getSeatedMemberIds(assignments: ResolvedAssignment[]): string[] {
  return assignments.flatMap((a) => (a.member ? [a.member.id] : []));
}

/**
 * Apply a role lock to `seatNumber`.
 * Sets assignmentType to "ROLE_LOCKED", sets role, clears member,
 * preserves isVisitorAnchor.
 * No-op if the seat is already locked to the same role (same roleId).
 * If seatNumber does not exist in the array, returns the original array unchanged.
 */
export function applyRoleLock(
  assignments: ResolvedAssignment[],
  seatNumber: number,
  roleId: string,
  roleName: string,
  roleSlug: string,
): ResolvedAssignment[] {
  const target = assignments.find((a) => a.seatNumber === seatNumber);
  if (!target) return assignments;
  if (target.assignmentType === "PERSON_LOCKED") return assignments;
  return assignments.map((a) => {
    if (a.seatNumber !== seatNumber) return a;
    if (a.assignmentType === "ROLE_LOCKED" && a.role?.id === roleId) return a; // no-op if already this role
    return {
      ...a,
      assignmentType: "ROLE_LOCKED" as const,
      member: null,
      role: { id: roleId, name: roleName, slug: roleSlug },
    };
  });
}

/**
 * Returns true if this seat can be edited (assign/clear).
 * - ROLE_LOCKED seats are always read-only (head table)
 * - Published orders (isDraft=false) are always read-only
 */
export function isEditable(
  assignment: ResolvedAssignment,
  isDraft: boolean,
): boolean {
  if (!isDraft) return false;
  if (assignment.assignmentType === "ROLE_LOCKED") return false;
  return true;
}
