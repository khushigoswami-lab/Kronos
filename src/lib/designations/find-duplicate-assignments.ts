import { findDuplicateAssignments as _findDuplicateAssignments } from "./find-duplicate-assignments.mjs";

export interface DuplicatableAssignment {
  clientId: string;
  roleDefinitionId: string;
  memberId: string;
  title?: string | null;
}

export function findDuplicateAssignments(
  assignments: ReadonlyArray<DuplicatableAssignment>,
): Set<string> {
  return _findDuplicateAssignments(assignments) as Set<string>;
}
