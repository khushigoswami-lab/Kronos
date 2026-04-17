/**
 * Flag role-assignment clientIds that need attention before save.
 *
 * Rule: inside a single role, if a member is assigned more than once, EVERY
 * instance must carry a non-empty, distinct sub-role title. A row is flagged
 * when either:
 *   - it is in a multi-assignment group (same role + same member, 2+ rows)
 *     AND its title is empty after trim — user needs to type a label, or
 *   - its normalized title (trim + lowercase) collides with another row's in
 *     the same group — titles must be distinct.
 *
 * This is stricter than the DB-level unique index
 * `(chapterId, roleDefinitionId, memberId, COALESCE(title, ''))` on purpose:
 * technically `(m1, null)` + `(m1, "Lead")` would pass the index, but the
 * blank row is confusing to readers ("which hat is this?"), so we require the
 * user to label every duplicate instance.
 *
 * @param {ReadonlyArray<{ clientId: string, roleDefinitionId: string, memberId: string, title?: string | null }>} assignments
 * @returns {Set<string>} Set of clientIds that need distinguishing titles.
 */
export function findDuplicateAssignments(assignments) {
  // Bucket by (role, member) so we can see multi-assignment groups.
  const groups = new Map();
  for (const a of assignments) {
    const key = `${a.roleDefinitionId}::${a.memberId}`;
    const list = groups.get(key);
    if (list) list.push(a);
    else groups.set(key, [a]);
  }

  const flagged = new Set();
  for (const list of groups.values()) {
    if (list.length < 2) continue; // single assignment — no constraint

    // Count normalized titles across the group so we know which collide.
    const titleCounts = new Map();
    for (const a of list) {
      const t = (a.title ?? "").trim().toLowerCase();
      titleCounts.set(t, (titleCounts.get(t) ?? 0) + 1);
    }

    for (const a of list) {
      const t = (a.title ?? "").trim().toLowerCase();
      const isBlank = t === "";
      const isCollision = (titleCounts.get(t) ?? 0) > 1;
      if (isBlank || isCollision) flagged.add(a.clientId);
    }
  }
  return flagged;
}
