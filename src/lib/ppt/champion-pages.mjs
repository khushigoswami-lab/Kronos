import { distributeEvenly } from "./generators/distribute-evenly.mjs";

export const CHAMPION_PAGE_CAP_EXCEEDED = "CHAMPION_PAGE_CAP_EXCEEDED";

export const CHAMPION_CATEGORY_ORDER = [
  "Most TYFCB",
  "Most Referrals",
  "Most 1-2-1s",
  "Most Visitors",
];

const MONTH_NAMES = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

/**
 * Show a "YYYY-MM" report-month key as words ("2026-09" -> "September 2026").
 * Anything that is not a valid month key is returned trimmed, so a title never
 * loses information and this never throws.
 *
 * @param {unknown} month
 * @returns {string}
 */
export function formatChampionMonth(month) {
  const raw = typeof month === "string" ? month.trim() : "";
  const match = /^(\d{4})-(\d{2})$/.exec(raw);
  if (!match) return raw;
  const monthIndex = Number(match[2]) - 1;
  if (monthIndex < 0 || monthIndex > 11) return raw;
  return `${MONTH_NAMES[monthIndex]} ${match[1]}`;
}

const categoryRank = new Map(CHAMPION_CATEGORY_ORDER.map((category, index) => [category, index]));

function championName(member) {
  if (typeof member?.displayName === "string" && member.displayName.trim()) {
    return member.displayName.trim();
  }
  if (typeof member?.name === "string" && member.name.trim()) {
    return member.name.trim();
  }
  return "";
}

function compareChampions(left, right) {
  const nameOrder = championName(left).localeCompare(championName(right), undefined, {
    sensitivity: "base",
  });
  if (nameOrder !== 0) return nameOrder;
  return String(left?.id ?? "").localeCompare(String(right?.id ?? ""));
}

function positiveTiedWinners(members) {
  const scored = (Array.isArray(members) ? members : [])
    .map((member) => ({ member, score: Number(member?.value) }))
    .filter(({ score }) => Number.isFinite(score) && score > 0);
  const highest = Math.max(0, ...scored.map(({ score }) => score));
  return scored
    .filter(({ score }) => score === highest)
    .map(({ member }) => member)
    .sort(compareChampions);
}

/**
 * Rule-based (PALMS) champions are not role assignments, so no role setting
 * limits them: every category uses the standard 1-8 member arrangement
 * (hero, 2, 3, 4, 3+2, 3+3, 4+3, 4+4) and starts a new slide only past 8.
 */
export const CHAMPION_PALMS_MAX_PER_PAGE = 8;

/**
 * Capacity for assignment-based (DESIGNATION) champions, which still follow
 * the role's maxPerSlide.
 */
export function clampChampionPageCapacity(maxPerSlide) {
  if (!Number.isFinite(maxPerSlide)) return 6;
  return Math.min(6, Math.max(1, Math.floor(maxPerSlide)));
}

/**
 * Count physical PALMS pages from already-selected tied-winner counts. This
 * deliberately preserves the one-category-per-page contract used by the full
 * page planner without manufacturing card data for numbering or health.
 * The page size is fixed (CHAMPION_PALMS_MAX_PER_PAGE); role settings do not apply.
 *
 * @param {{ categoryWinnerCounts?: Record<string, number> }} args
 * @returns {number}
 */
export function countChampionPages({ categoryWinnerCounts = {} } = {}) {
  const capacity = CHAMPION_PALMS_MAX_PER_PAGE;
  return CHAMPION_CATEGORY_ORDER.reduce((pageCount, category) => {
    const rawCount = Number(categoryWinnerCounts?.[category]);
    const winnerCount = Number.isFinite(rawCount) && rawCount > 0
      ? Math.floor(rawCount)
      : 0;
    return pageCount + Math.ceil(winnerCount / capacity);
  }, 0);
}

/**
 * Produce the final champion source and physical-page plan shared by
 * generation, health, and numbering. PALMS champions ignore the role's
 * maxPerSlide / max-pages settings entirely (8 per slide, no cap warning);
 * the assignment-based fallback keeps them, and its page cap only warns,
 * never removing a winner from the plan.
 *
 * @param {{ palmsGroups?: Array<{ category: string; members: Array<Record<string, unknown> & { value?: number }> }>; designationMembers?: Array<Record<string, unknown>>; maxPerSlide?: number; advisoryPageCap?: number|null; slideKey?: string; month?: string }} args
 */
export function buildChampionPagePlan({
  palmsGroups = [],
  designationMembers = [],
  maxPerSlide,
  advisoryPageCap,
  slideKey = "slide_37_champions",
  month,
} = {}) {
  const palms = (Array.isArray(palmsGroups) ? palmsGroups : [])
    .map((group) => ({
      category: String(group?.category ?? ""),
      members: positiveTiedWinners(group?.members),
    }))
    .filter((group) => group.category && group.members.length > 0)
    .sort((left, right) => {
      const leftRank = categoryRank.get(left.category) ?? Number.MAX_SAFE_INTEGER;
      const rightRank = categoryRank.get(right.category) ?? Number.MAX_SAFE_INTEGER;
      return leftRank - rightRank || left.category.localeCompare(right.category);
    });

  const source = palms.length > 0 ? "PALMS" : "DESIGNATION";
  const capacity = source === "PALMS"
    ? CHAMPION_PALMS_MAX_PER_PAGE
    : clampChampionPageCapacity(maxPerSlide);
  const groups = palms.length > 0
    ? palms
    : [{
        category: "Champions of the Month",
        members: (Array.isArray(designationMembers) ? designationMembers : []).slice().sort(compareChampions),
      }];

  const monthLabel = formatChampionMonth(month);
  const pages = [];
  for (const group of groups) {
    const chunkSizes = distributeEvenly(group.members.length, capacity);
    const categoryPageCount = chunkSizes.length;
    let offset = 0;
    for (let i = 0; i < chunkSizes.length; i++) {
      const chunkSize = chunkSizes[i];
      const pageIndex = pages.length + 1;
      const categoryPageIndex = i + 1;
      pages.push({
        key: pageIndex === 1 ? slideKey : `${slideKey}__${pageIndex}`,
        category: group.category,
        title: group.category === "Most Visitors"
          ? "For Adding Value To The Chapter"
          : `${group.category}${monthLabel ? ` - ${monthLabel}` : ""}`,
        categoryHeading: group.category === "Most Visitors"
          ? "For Adding Value To The Chapter"
          : `${group.category}${monthLabel ? ` — ${monthLabel}` : ""}`,
        month,
        monthLabel,
        pageIndex,
        categoryPageIndex,
        categoryPageCount,
        members: group.members.slice(offset, offset + chunkSize),
      });
      offset += chunkSize;
    }
  }

  const configuredCap = source === "DESIGNATION" && Number.isFinite(advisoryPageCap) && advisoryPageCap > 0
    ? Math.floor(advisoryPageCap)
    : undefined;
  const warnings = configuredCap && pages.length > configuredCap
    ? [{
        code: CHAMPION_PAGE_CAP_EXCEEDED,
        slideKey,
        configuredCap,
        requiredPages: pages.length,
      }]
    : [];

  return { source, capacity, pages, warnings };
}
