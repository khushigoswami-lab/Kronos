/**
 * Pure helper for /designations Change F+G2: when the URL has
 * `?highlight=<roleId>`, resolve which frequency tab to switch to so the
 * scroll-into-view + ring flash effect runs against the right tab. Returns
 * null when the highlight cannot be resolved (no id, no roles loaded yet,
 * or the role doesn't exist).
 */
export type FrequencyTab = "WEEKLY" | "MONTHLY" | "TENURE";

export function resolveHighlightTab(
  highlightRoleId: string | null | undefined,
  roles: ReadonlyArray<{ id: string; frequency: string }>,
): FrequencyTab | null {
  if (!highlightRoleId) return null;
  if (roles.length === 0) return null;
  const role = roles.find((r) => r.id === highlightRoleId);
  if (!role) return null;
  if (role.frequency === "WEEKLY" || role.frequency === "MONTHLY" || role.frequency === "TENURE") {
    return role.frequency;
  }
  return null;
}
