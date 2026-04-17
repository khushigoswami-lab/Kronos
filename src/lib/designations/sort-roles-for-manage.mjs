/**
 * Sort roles for the "Manage Roles" section of the designations page.
 * Active roles come first (alphabetical by name), then inactive roles (also alphabetical).
 * Case-insensitive. Does not mutate the input array.
 *
 * @template {{ name: string, isActive: boolean }} R
 * @param {readonly R[]} roles
 * @returns {R[]}
 */
export function sortRolesForManage(roles) {
  return [...roles].sort((a, b) => {
    if (a.isActive !== b.isActive) return a.isActive ? -1 : 1;
    return a.name.localeCompare(b.name, undefined, { sensitivity: "base" });
  });
}
