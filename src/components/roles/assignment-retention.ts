export type AssignmentRow = { id?: string; roleDefinitionId: string; memberId: string; title?: string | null; isPrimary: boolean; order: number };
/** Retained rows carry stable IDs and exact historical fields; explicit new rows have no ID. */
export function assignmentSaveRows<T extends AssignmentRow>(rows: T[], baseline: T[], inactiveRoleIds: Set<string>): AssignmentRow[] {
  const originals = new Map(baseline.filter((row) => row.id).map((row) => [row.id!, row]));
  const result = rows.map((row) => {
    const original = row.id ? originals.get(row.id) : undefined;
    if (inactiveRoleIds.has(row.roleDefinitionId)) {
      if (!original) throw new Error("Inactive role assignments are read-only.");
      return { id: original.id, roleDefinitionId: original.roleDefinitionId, memberId: original.memberId, title: original.title ?? null, isPrimary: original.isPrimary, order: original.order };
    }
    return { ...(row.id ? { id: row.id } : {}), roleDefinitionId: row.roleDefinitionId, memberId: row.memberId, title: original && row.title === original.title ? original.title ?? null : row.title?.trim() || null, isPrimary: row.isPrimary, order: row.order };
  });
  for (const original of baseline) if (original.id && inactiveRoleIds.has(original.roleDefinitionId) && !result.some((row) => row.id === original.id)) result.push({ id: original.id, roleDefinitionId: original.roleDefinitionId, memberId: original.memberId, title: original.title ?? null, isPrimary: original.isPrimary, order: original.order });
  return result;
}