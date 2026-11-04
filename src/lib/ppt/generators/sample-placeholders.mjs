// Pure, DB-free helpers for the "sample deck" mode of the PPT generator.
//
// A sample deck fills ROLE slides that have no active holder with clearly fake
// placeholder holders, so a brand-new chapter can see what its deck looks like.
// Nothing here reads or writes the database: the functions take plain objects
// and return NEW plain objects. The fake holders have no `id`, no photo and no
// profile, so no later step can match them to (or write them as) a real member.
//
// Name convention: first name "Sample", last name "Holder <n>", company
// "Sample Company", category "Sample Category". Title Case, obviously fake, never
// a real person's name. The number keeps several fake holders of one slide apart.

import {
  MULTI_MEMBER_TEMPLATES,
  SPONSOR_SEQUENCE_TEMPLATES,
  designationRolePageCapacity,
} from "../designation-slide-count.mjs";

export const SAMPLE_FIRST_NAME = "Sample";
export const SAMPLE_LAST_NAME = "Holder";
export const SAMPLE_COMPANY = "Sample Company";
export const SAMPLE_CATEGORY = "Sample Category";

/**
 * Download names of real decks always start with "BNI" (see formatChapterFilenamePrefix),
 * so a name that starts with this prefix can only come from a sample deck.
 */
export const SAMPLE_FILENAME_PREFIX = "Sample_";

/** Most holders a sample shows on one multi-holder role slide (one page, never overflow). */
const MAX_SAMPLE_HOLDERS = 3;
/** A sponsor sequence shows two name cards. */
const SEQUENCE_SAMPLE_HOLDERS = 2;

/** @param {unknown} filename */
export function isSampleDeckFilename(filename) {
  return typeof filename === "string" && filename.startsWith(SAMPLE_FILENAME_PREFIX);
}

/**
 * Same rule as the K3.2 filter in designation-core.mjs: a missing status counts as active.
 * @param {any} member
 */
function isActiveHolder(member) {
  return Boolean(member && (!member.status || member.status === "ACTIVE"));
}

/**
 * @param {number} count
 * @returns {Array<{ firstName: string; lastName: string; company: string; category: string; status: string; subRoleTitle: null; profile: null }>}
 */
export function samplePlaceholderMembers(count) {
  const holders = [];
  for (let index = 1; index <= count; index += 1) {
    holders.push({
      firstName: SAMPLE_FIRST_NAME,
      lastName: `${SAMPLE_LAST_NAME} ${index}`,
      company: SAMPLE_COMPANY,
      category: SAMPLE_CATEGORY,
      status: "ACTIVE",
      subRoleTitle: null,
      profile: null,
    });
  }
  return holders;
}

/**
 * How many fake holders one role gets. A role that does not allow several holders gets one.
 * A role that does allows: 2 for a sponsor sequence, up to 3 (and never more than one page)
 * for multi_person / champions_auto, otherwise 1.
 * @param {{ allowMultiple?: boolean; maxPerSlide?: number }} role
 * @param {string[]} templateKeys the role's mapping template keys
 */
export function sampleHolderCount(role, templateKeys) {
  if (role.allowMultiple !== true) return 1;
  let count = 1;
  for (const templateKey of templateKeys) {
    if (SPONSOR_SEQUENCE_TEMPLATES.has(templateKey)) {
      count = Math.max(count, SEQUENCE_SAMPLE_HOLDERS);
    } else if (MULTI_MEMBER_TEMPLATES.has(templateKey)) {
      count = Math.max(
        count,
        Math.min(MAX_SAMPLE_HOLDERS, designationRolePageCapacity(templateKey, role.maxPerSlide)),
      );
    }
  }
  return count;
}

/**
 * Returns NEW groups: every group whose role is active, has at least one slide mapping and
 * has no ACTIVE holder gets fake holders instead of its members. Any other group is returned
 * as the same object. A role with only departed holders is filled too, and the departed
 * member objects are not copied into the result. Never mutates its input.
 *
 * @template {{ role: any, members: any[] }} G
 * @param {G[]} groups
 * @param {{ lookupCatalogTemplateKey?: (slideId: string) => string | undefined }} [deps]
 * @returns {G[]}
 */
export function applySamplePlaceholders(groups, deps = {}) {
  const { lookupCatalogTemplateKey = () => undefined } = deps;
  return groups.map((group) => {
    const role = group.role;
    const mappings = role && Array.isArray(role.slideMappings) ? role.slideMappings : [];
    if (!role || role.isActive === false || mappings.length === 0) return group;
    if ((group.members ?? []).some(isActiveHolder)) return group;
    const templateKeys = mappings
      .map((mapping) => mapping.templateKey ?? lookupCatalogTemplateKey(mapping.slideId))
      .filter((templateKey) => typeof templateKey === "string" && templateKey.length > 0);
    return { ...group, members: samplePlaceholderMembers(sampleHolderCount(role, templateKeys)) };
  });
}
