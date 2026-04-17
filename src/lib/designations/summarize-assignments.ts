import { summarizeAssignments as _summarizeAssignments } from "./summarize-assignments.mjs";

export interface AssignmentSummary {
  total: number;
  uniqueMembers: number;
  hasDuplicates: boolean;
}

export function summarizeAssignments(
  assignments: ReadonlyArray<{ memberId: string }>,
): AssignmentSummary {
  return _summarizeAssignments(assignments) as AssignmentSummary;
}
