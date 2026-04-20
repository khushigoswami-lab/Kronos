/**
 * Count role-assignment differences between the server baseline and the
 * current working set.
 *
 * Used by the /designations sticky save bar to show "N unsaved change(s)".
 *
 * Identity is the triple `(roleDefinitionId, memberId, normalizedTitle)` —
 * the same shape the DB unique index treats as a row. Pure reordering of the
 * in-memory list therefore does NOT count as a change. Each added row,
 * removed row, or title edit counts as exactly one change.
 *
 * Title normalization: `null`, `undefined`, empty, and whitespace-only titles
 * are all equivalent; non-empty titles are compared with `.trim().toLowerCase()`
 * so "Lead" and "  lead  " are the same value.
 *
 * @param {ReadonlyArray<{ roleDefinitionId: string, memberId: string, title?: string | null }>} baseline
 *   The initial list loaded from the server.
 * @param {ReadonlyArray<{ roleDefinitionId: string, memberId: string, title?: string | null }>} current
 *   The current working list.
 * @returns {number} Count of added + removed + retitled rows.
 */
export function countAssignmentChanges(baseline, current) {
  // Group by (role, member) so we can diff titles within a group. That lets us
  // count a retitle as ONE change (instead of an add + a remove), and it
  // handles the allowMultiple case where the same member holds multiple titles
  // within one role.
  const baseGroups = groupByRoleAndMember(baseline);
  const currGroups = groupByRoleAndMember(current);

  const keys = new Set([...baseGroups.keys(), ...currGroups.keys()]);
  let changes = 0;

  for (const key of keys) {
    const baseTitles = baseGroups.get(key) ?? new Map();
    const currTitles = currGroups.get(key) ?? new Map();

    // Per-title bag diff: for each normalized title, the delta between the
    // baseline count and the current count tells us how many rows were added
    // or removed at that title. Summed absolute differences across all titles
    // in the group = total mutations, except we then apply a retitle
    // "discount" — one add + one remove in the same group count as one edit.
    const titleKeys = new Set([...baseTitles.keys(), ...currTitles.keys()]);
    let adds = 0;
    let removes = 0;
    for (const t of titleKeys) {
      const delta = (currTitles.get(t) ?? 0) - (baseTitles.get(t) ?? 0);
      if (delta > 0) adds += delta;
      else if (delta < 0) removes += -delta;
    }
    // Pair adds with removes as retitles; each pair = 1 edit (not 2 rows).
    const retitles = Math.min(adds, removes);
    const netAdds = adds - retitles;
    const netRemoves = removes - retitles;
    changes += retitles + netAdds + netRemoves;
  }

  return changes;
}

function normalizeTitle(title) {
  if (title == null) return "";
  return String(title).trim().toLowerCase();
}

function groupByRoleAndMember(rows) {
  const groups = new Map();
  for (const r of rows) {
    const key = `${r.roleDefinitionId}::${r.memberId}`;
    const titles = groups.get(key) ?? new Map();
    const t = normalizeTitle(r.title);
    titles.set(t, (titles.get(t) ?? 0) + 1);
    groups.set(key, titles);
  }
  return groups;
}
