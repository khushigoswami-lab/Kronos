/**
 * Pick the subtitle that represents "what this person does" when the
 * slide's displayMode is ROLE_TITLE.
 *
 * If the assignment has its own sub-role title (e.g. "Go Green Coordinator"
 * inside a "Membership Committee" role), that wins. Otherwise the parent
 * role name is used as the fallback.
 *
 * Whitespace-only sub-role titles fall back to the role name so accidental
 * blanks don't become mysterious blank lines on slides.
 *
 * @param {string} roleName
 * @param {string | null | undefined} subRoleTitle
 * @returns {string}
 */
export function resolveRoleSubtitle(roleName, subRoleTitle) {
  const trimmed = (subRoleTitle ?? "").trim();
  return trimmed.length > 0 ? trimmed : roleName;
}
