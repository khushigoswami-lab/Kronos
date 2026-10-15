// Pure helper: given a DESIGNATION mapping's templateKey and associated counts,
// return how many rendered slides it will produce. Used by slide-numbering
// and slide-health to allocate correct cumulative positions.
//
// Keeps the template-specific split logic in ONE place so the generator
// (generators/designation.ts) and the numbering/health layers cannot drift.
//
// Shipped as .mjs so node:test consumes it without a TS runtime.

/**
 * Templates that render a single member per slide. When a role mapped to one
 * of these has N>1 designations, the generator emits N slides (first keeps
 * the original slideId, rest get `__2`, `__3`, …).
 */
import { clampChampionPageCapacity } from "./champion-pages.mjs";
import { distributeEvenly } from "./generators/distribute-evenly.mjs";

export const SINGLE_MEMBER_TEMPLATES = new Set([
  "single_person",
  "presenter_card",
  "side_by_side",
  "sponsor_card",
]);

/**
 * Templates that render a list of members and therefore split across
 * multiple slides when a role has more members than `maxPerSlide`.
 * `grid` / `committee` retired 2026-04-18; all configs migrated to
 * `multi_person`.
 *
 * Designation pages balance holders across the configured capacity;
 * only Champions uses 2+2 for four holders. Page caps are advisory
 * and never discard assigned holders.
 */
export const MULTI_MEMBER_TEMPLATES = new Set(["multi_person", "champions_auto"]);

/** Legacy exported default; designation generation does not enforce a page cap. */
export const CHAMPIONS_AUTO_MAX_PAGES = 2;

/**
 * Templates that emit an interleaved sequence of "name" + "video" units per
 * member. `slide_49_silver_sponsor_announce` uses this: for each sponsor we
 * emit a name-card unit, and (when the sponsor has uploaded a Product/Service
 * video) a video unit right after.
 */
export const SPONSOR_SEQUENCE_TEMPLATES = new Set(["sponsor_video_sequence"]);

/** Eight is safe for both rectangle (8) and circle (10) role renderers.
 * Plan once here so Python never adds hidden physical pages behind numbering.
 */
export function designationRolePageCapacity(templateKey, maxPerSlide) {
  if (templateKey === "champions_auto") return clampChampionPageCapacity(maxPerSlide);
  return Number.isFinite(maxPerSlide)
    ? Math.min(8, Math.max(1, Math.floor(maxPerSlide))) : 8;
}

/** Shared physical page policy, independent of generator I/O. */
export function designationRolePageSizes(memberCount, templateKey, maxPerSlide) {
  if (memberCount <= 0) return [];
  const capacity = designationRolePageCapacity(templateKey, maxPerSlide);
  return distributeEvenly(memberCount,
    templateKey === "champions_auto" && memberCount === 4 ? Math.min(2, capacity) : capacity);
}

/**
 * Compute the number of rendered slides for a DESIGNATION mapping.
 *
 * @param {object} args
 * @param {string} args.templateKey  The mapping's templateKey (e.g. "multi_person").
 * @param {number} args.memberCount  Number of designations (members) for the role.
 * @param {number} args.maxPerSlide  Role's maxPerSlide (only used by multi_person).
 * @param {number|null|undefined} [args.maxSlidePages] Legacy advisory page cap.
 *   Accepted for API compatibility; actual generation retains all holders.
 * @param {number} [args.videoCount] Count of members with a productServiceVideo,
 *                                    only consulted for sponsor_video_sequence.
 * @returns {number}
 */
export function computeDesignationSlideCount({
  templateKey,
  memberCount,
  maxPerSlide,
  videoCount = 0,
}) {
  if (memberCount <= 0) return 0;

  if (MULTI_MEMBER_TEMPLATES.has(templateKey)) {
    return designationRolePageSizes(memberCount, templateKey, maxPerSlide).length;
  }

  if (SINGLE_MEMBER_TEMPLATES.has(templateKey)) {
    // One rendered slide per designation.
    return memberCount;
  }

  if (SPONSOR_SEQUENCE_TEMPLATES.has(templateKey)) {
    // N name-card units + one video unit per sponsor that has a video.
    return memberCount + videoCount;
  }

  // Unknown template — conservative default: 1 rendered slide when any member
  // is assigned, 0 otherwise. Matches the safe fallback the pure numbering
  // function uses for unknown slides.
  return 1;
}
