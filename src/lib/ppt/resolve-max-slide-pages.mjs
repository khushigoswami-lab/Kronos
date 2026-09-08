/**
 * Resolve the effective overflow page cap for a DESIGNATION multi-member role.
 *
 * Priority:
 *   1. RoleDefinition.maxSlidePages (explicit)
 *   2. chapter.settings.championsMaxSlidePages (champions_auto only)
 *   3. CHAMPIONS_AUTO_MAX_PAGES for champions_auto
 *   4. null = unlimited (multi_person)
 *
 * Pure .mjs so node:test and generators share one helper.
 */

import { CHAMPIONS_AUTO_MAX_PAGES } from "./designation-slide-count.mjs";

/**
 * @param {object} args
 * @param {string} args.templateKey
 * @param {number|null|undefined} args.roleMaxSlidePages
 * @param {number|null|undefined} [args.chapterChampionsMaxSlidePages]
 * @returns {number|null}
 */
export function resolveMaxSlidePages({
  templateKey,
  roleMaxSlidePages,
  chapterChampionsMaxSlidePages,
}) {
  if (typeof roleMaxSlidePages === "number" && roleMaxSlidePages > 0) {
    return roleMaxSlidePages;
  }
  if (templateKey === "champions_auto") {
    if (
      typeof chapterChampionsMaxSlidePages === "number" &&
      chapterChampionsMaxSlidePages > 0
    ) {
      return chapterChampionsMaxSlidePages;
    }
    return CHAMPIONS_AUTO_MAX_PAGES;
  }
  return null;
}
