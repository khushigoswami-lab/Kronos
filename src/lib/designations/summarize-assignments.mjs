/**
 * Summarize a list of role assignments.
 *
 * Returns total assignment count, unique member count, and whether duplicates
 * (same member assigned more than once) exist. Used by the designations page
 * header badge so the user can see at a glance that `N assignments` may span
 * fewer distinct members.
 *
 * @param {ReadonlyArray<{ memberId: string }>} assignments
 * @returns {{ total: number, uniqueMembers: number, hasDuplicates: boolean }}
 */
export function summarizeAssignments(assignments) {
  const total = assignments.length;
  const unique = new Set();
  for (const a of assignments) unique.add(a.memberId);
  const uniqueMembers = unique.size;
  return { total, uniqueMembers, hasDuplicates: uniqueMembers < total };
}
