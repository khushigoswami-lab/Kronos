/** These designation slugs grant private chapter authority. */
export function isProtectedAssignmentRole(slug: string): boolean {
  return ["showrunner", "president", "vp", "vice-president"].includes(slug.trim().toLowerCase());
}
