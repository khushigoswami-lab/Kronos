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
 * `champions_auto` (R11 M35): renders 0..6 members on a SINGLE slide
 * (auto-switching between sponsor_card-style for N=1 and a grid for
 * N≥2). With maxPerSlide=6 the role yields exactly one rendered slide
 * for any assignment count up to 6; beyond that the generator splits
 * across at most 2 pages (never `__3`+). The Python template
 * defensively caps each slide at 6 to keep the grid sane.
 */
export const MULTI_MEMBER_TEMPLATES = new Set(["multi_person", "champions_auto"]);

/** Hard page cap for champions_auto overflow (Kronos / multi-winner). */
export const CHAMPIONS_AUTO_MAX_PAGES = 2;

/**
 * Templates that emit an interleaved sequence of "name" + "video" units per
 * member. `slide_49_silver_sponsor_announce` uses this: for each sponsor we
 * emit a name-card unit, and (when the sponsor has uploaded a Product/Service
 * video) a video unit right after.
 */
export const SPONSOR_SEQUENCE_TEMPLATES = new Set(["sponsor_video_sequence"]);

/**
 * Compute the number of rendered slides for a DESIGNATION mapping.
 *
 * @param {object} args
 * @param {string} args.templateKey  The mapping's templateKey (e.g. "multi_person").
 * @param {number} args.memberCount  Number of designations (members) for the role.
 * @param {number} args.maxPerSlide  Role's maxPerSlide (only used by multi_person).
 * @param {number|null|undefined} [args.maxSlidePages] Optional hard page cap from
 *   RoleDefinition.maxSlidePages. null/undefined → template default
 *   (champions_auto: CHAMPIONS_AUTO_MAX_PAGES, multi_person: unlimited).
 * @param {number} [args.videoCount] Count of members with a productServiceVideo,
 *                                    only consulted for sponsor_video_sequence.
 * @returns {number}
 */
export function computeDesignationSlideCount({
  templateKey,
  memberCount,
  maxPerSlide,
  maxSlidePages,
  videoCount = 0,
}) {
  if (memberCount <= 0) return 0;

  if (templateKey === "champions_auto") {
    const max = maxPerSlide || 6;
    const uncapped = Math.max(1, Math.ceil(memberCount / max));
    const pageCap =
      typeof maxSlidePages === "number" && maxSlidePages > 0
        ? maxSlidePages
        : CHAMPIONS_AUTO_MAX_PAGES;
    return Math.min(pageCap, uncapped);
  }

  if (MULTI_MEMBER_TEMPLATES.has(templateKey)) {
    const max = maxPerSlide || 8;
    const uncapped = Math.max(1, Math.ceil(memberCount / max));
    if (typeof maxSlidePages === "number" && maxSlidePages > 0) {
      return Math.min(maxSlidePages, uncapped);
    }
    return uncapped;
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
