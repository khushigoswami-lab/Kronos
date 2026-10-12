/**
 * Pure, side-effect-free helpers for the per-seat assignment editor.
 * All functions return new arrays — no mutation.
 */

import type { ResolvedAssignment } from "@/types/seating";
import { isInactiveSeatHolder } from "./member-status";

type MemberStub = { id: string; firstName: string; lastName: string };

export function sortMembersByDisplayName<T extends MemberStub>(members: T[]): T[] {
  return [...members].sort((a, b) =>
    `${a.firstName} ${a.lastName}`.trim().localeCompare(`${b.firstName} ${b.lastName}`.trim(), undefined, { sensitivity: "base" }) ||
    a.id.localeCompare(b.id),
  );
}

function locked(assignment?: ResolvedAssignment): boolean {
  return assignment?.assignmentType === "PERSON_LOCKED" || assignment?.assignmentType === "ROLE_LOCKED";
}

function empty(seatNumber: number): ResolvedAssignment {
  return { seatNumber, assignmentType: "EMPTY", member: null, role: null, isVisitorAnchor: false };
}

function withMember(assignment: ResolvedAssignment, member: MemberStub | null): ResolvedAssignment {
  return { ...assignment, assignmentType: member ? "FREE" : "EMPTY", member: member ? { id: member.id, firstName: member.firstName, lastName: member.lastName } : null, role: null, isVisitorAnchor: false };
}

/**
 * Assign `memberId` to `seatNumber`.
 * Upsert the target; move or swap an already seated member atomically.
 * Active locked positions require explicit unlocking first. An inactive target
 * is removed with its lock in this same change, never swapped to another seat.
 */
export function applyAssign(
  assignments: ResolvedAssignment[],
  seatNumber: number,
  memberId: string,
  memberPool: MemberStub[],
): ResolvedAssignment[] {
  const member = memberPool.find((m) => m.id === memberId);
  if (!member) throw new Error("This member is no longer available. Refresh the roster and try again.");
  const target = assignments.find((a) => a.seatNumber === seatNumber) ?? empty(seatNumber);
  const source = assignments.find((a) => a.member?.id === memberId && a.seatNumber !== seatNumber);
  const removesInactive = isInactiveSeatHolder(target.member);
  if (locked(target) && !removesInactive) throw new Error(`Seat ${seatNumber} is locked. Unlock it before changing its member.`);
  if (locked(source)) throw new Error(`Seat ${source!.seatNumber} is locked. Unlock it before moving this member.`);
  const next = assignments.map((a) => {
    if (a.seatNumber === seatNumber) return withMember(a, member);
    if (a.seatNumber === source?.seatNumber) return removesInactive ? empty(a.seatNumber) : withMember(a, target.member);
    return a;
  });
  if (!assignments.some((a) => a.seatNumber === seatNumber)) next.push(withMember(target, member));
  return next;
}

/**
 * Clear the assignment at `seatNumber`.
 * Sets assignmentType to "EMPTY", nulls member and role, clears legacy flags.
 * Clearing an inactive holder removes its lock atomically; active locks still
 * require explicit unlocking first.
 */
export function applyClear(
  assignments: ResolvedAssignment[],
  seatNumber: number,
): ResolvedAssignment[] {
  const target = assignments.find((a) => a.seatNumber === seatNumber);
  if (!target) return assignments;
  if (locked(target) && !isInactiveSeatHolder(target.member)) throw new Error(`Seat ${seatNumber} is locked. Unlock it before clearing the seat.`);
  return assignments.map((a) => a.seatNumber === seatNumber ? empty(seatNumber) : a);
}

/** Explicitly lock a person or recover any legacy lock, including empty locks. */
export function applyLockToggle(assignments: ResolvedAssignment[], seatNumber: number): ResolvedAssignment[] {
  const target = assignments.find((a) => a.seatNumber === seatNumber);
  if (!target) throw new Error("Assign a member before locking this seat.");
  if (!locked(target) && !target.member) throw new Error("Assign a member before locking this seat.");
  return assignments.map((a) => {
    if (a.seatNumber !== seatNumber) return a;
    return locked(a) ? withMember(a, a.member) : { ...a, assignmentType: "PERSON_LOCKED", role: null, isVisitorAnchor: false };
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
 * Sets assignmentType to "ROLE_LOCKED", sets role, retains member identity.
 * No-op if the seat is already locked to the same role (same roleId).
 * The server resolves the current role holder for a missing member.
 */
export function applyRoleLock(
  assignments: ResolvedAssignment[],
  seatNumber: number,
  roleId: string,
  roleName: string,
  roleSlug: string,
): ResolvedAssignment[] {
  const target = assignments.find((a) => a.seatNumber === seatNumber) ?? empty(seatNumber);
  if (locked(target)) {
    if (target.assignmentType === "ROLE_LOCKED" && target.role?.id === roleId) return assignments;
    throw new Error(`Seat ${seatNumber} is locked. Unlock it before changing its role.`);
  }
  const next = assignments.some((a) => a.seatNumber === seatNumber) ? assignments : [...assignments, target];
  return next.map((a) => {
    if (a.seatNumber !== seatNumber) return a;
    if (a.assignmentType === "ROLE_LOCKED" && a.role?.id === roleId) return a; // no-op if already this role
    return {
      ...a,
      assignmentType: "ROLE_LOCKED" as const,
      member: a.member,
      role: { id: roleId, name: roleName, slug: roleSlug },
      isVisitorAnchor: false,
    };
  });
}

/**
 * Returns true if this seat can be edited (assign/clear).
 * - Draft seats can expose explicit unlock controls.
 * - Published orders (isDraft=false) are always read-only
 */
export function isEditable(
  assignment: ResolvedAssignment,
  isDraft: boolean,
): boolean {
  return isDraft;
}
