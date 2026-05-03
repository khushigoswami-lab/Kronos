/**
 * Pick the subtitle that represents "what this person does" when the
 * slide's displayMode is ROLE_TITLE.
 *
 * If the assignment has its own sub-role title (e.g. "Go Green Coordinator"
 * inside a "Membership Committee" role), that wins.
 *
 * C5 (2026-05-03): blank/null/undefined/whitespace-only subRoleTitle now
 * returns "" (empty string). Previously it fell back to the parent role
 * name, but Sasha wants roles like "Visitor Host Team" or "Mentor" to
 * render each member with only name + photo when no sub-role title is
 * set on the assignment. The slide title itself ("Visitor Host Team")
 * announces the role; per-member subtitles stay blank by default.
 *
 * The roleName param is retained for API compatibility (callers don't
 * need to change) but is no longer used.
 *
 * @param {string} _roleName  retained for API compatibility (unused)
 * @param {string | null | undefined} subRoleTitle
 * @returns {string}
 */
export function resolveRoleSubtitle(_roleName, subRoleTitle) {
  return (subRoleTitle ?? "").trim();
}
