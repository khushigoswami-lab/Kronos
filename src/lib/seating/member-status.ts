import type { ResolvedAssignment } from "@/types/seating";

/** Status comes from the seating API; missing status is never counted as ACTIVE. */
export function isActiveSeatHolder(member: ResolvedAssignment["member"]): boolean {
  return member !== null && "status" in member && member.status === "ACTIVE";
}

export function isInactiveSeatHolder(member: ResolvedAssignment["member"]): boolean {
  return member !== null && "status" in member && member.status !== "ACTIVE";
}
