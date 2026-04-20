import { countAssignmentChanges as _countAssignmentChanges } from "./count-assignment-changes.mjs";

export interface AssignmentRow {
  roleDefinitionId: string;
  memberId: string;
  title?: string | null;
}

/**
 * Count role-assignment differences between the server baseline and the
 * current working set. See ./count-assignment-changes.mjs for the full spec
 * and tests/unit/count-assignment-changes.test.mjs for the behavioural tests.
 */
export function countAssignmentChanges(
  baseline: ReadonlyArray<AssignmentRow>,
  current: ReadonlyArray<AssignmentRow>,
): number {
  return _countAssignmentChanges(baseline, current) as number;
}
