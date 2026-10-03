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
export type AccountAssignmentRow = { id?: string; roleDefinitionId: string; title: string | null; isPrimary: boolean; order: number };
/** Current account rows retain every exact ID/subrole. Role checkboxes affect active selections only. */
export function accountAssignmentSaveRows(existing: (AccountAssignmentRow & { id: string })[], selectedRoleIds: string[], inactiveRoleIds: Set<string>): AccountAssignmentRow[] {
  const selected = new Set(selectedRoleIds);
  const rows: AccountAssignmentRow[] = existing.filter((row) => selected.has(row.roleDefinitionId) || inactiveRoleIds.has(row.roleDefinitionId)).map((row) => ({ id: row.id, roleDefinitionId: row.roleDefinitionId, title: row.title, isPrimary: row.isPrimary, order: row.order }));
  let order = existing.reduce((maximum, row) => Math.max(maximum, row.order), -1) + 1;
  for (const roleDefinitionId of selected) if (!existing.some((row) => row.roleDefinitionId === roleDefinitionId)) {
    if (inactiveRoleIds.has(roleDefinitionId)) throw new Error("Inactive role assignments are read-only.");
    rows.push({ roleDefinitionId, title: null, isPrimary: false, order: order++ });
  }
  return rows;
}
