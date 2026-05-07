/**
 * Compute cumulative rendered-slide positions for each SlideDefinition.
 *
 * The slide manager UI lists one row per SlideDefinition, but the actual
 * rendered PPT can have MORE slides because:
 *   - DESIGNATION slides with `multi_person` split into chunks when a role
 *     has more members than `maxPerSlide` (see generators/designation.ts).
 *   - DATA_DRIVEN slides like `slide_46_weekly_presentation` and
 *     `slide_66_referrals_testimonials` produce one slide per active member.
 *   - DATA_DRIVEN `slide_37_champions` produces one slide per champion
 *     category.
 *
 * This pure function takes:
 *   - `defs`: SlideDefinitions in the chapter's display order
 *   - `counts`: a map from slideKey to how many rendered slides that row
 *     produces (0 means no data; undefined means "unknown" → defaults to 1)
 *
 * And returns a map from slideKey to `{ start, end }` where start/end are
 * 1-based cumulative positions in the generated deck. Disabled rows and
 * zero-count rows get the sentinel `{ start: 0, end: 0 }` so the UI can
 * render "—" without gaps in the numbering of sibling rows.
 *
 * R11 M33 INVARIANT — the renderer at ppt-service/slide_templates.py:72-107
 * ALWAYS emits a slide when `template_name in TEMPLATE_MAP`, even when the
 * data behind it is empty. The .ts caller (`fetchSlideNumbering`) MUST
 * therefore pass count=1 (NOT 0) for DESIGNATION rows that have no
 * RoleSlideMapping — those still render a placeholder slide. If callers
 * pass count=0 for such phantoms, the helper's slide # will drift below
 * the actual deck position by the number of phantoms that precede it.
 *
 * Authored as a `.mjs` module so `node:test` can consume it without a
 * TypeScript runtime. The sibling `slide-numbering.ts` re-exports it.
 *
 * @typedef {{ start: number; end: number }} SlideRange
 *
 * @param {Array<{ slideKey: string; slideType: string; templateKey: string; isEnabled: boolean }>} defs
 * @param {Record<string, number>} counts
 * @returns {Record<string, SlideRange>}
 */
export function computeSlideNumberingPure(defs, counts) {
  /** @type {Record<string, SlideRange>} */
  const ranges = {};
  let pos = 1;

  for (const def of defs) {
    if (!def.isEnabled) {
      ranges[def.slideKey] = { start: 0, end: 0 };
      continue;
    }

    // Default to 1 when the count is unknown — safe fallback so unfamiliar
    // slide types still show a position rather than a dash.
    const raw = counts[def.slideKey];
    const count = typeof raw === "number" ? raw : 1;

    if (count <= 0) {
      ranges[def.slideKey] = { start: 0, end: 0 };
      continue;
    }

    // Base key keeps the full range so existing consumers ("Slides N–M") work.
    ranges[def.slideKey] = { start: pos, end: pos + count - 1 };

    // C27.2: emit individual page entries (__2, __3, …) for multi-page slides
    // so the /slide-manager UI can show a numbered row for each physical page.
    // Page 1 is the base key itself; overflow pages start at index 2.
    if (count > 1) {
      for (let page = 2; page <= count; page++) {
        ranges[`${def.slideKey}__${page}`] = { start: pos + page - 1, end: pos + page - 1 };
      }
    }

    pos += count;
  }

  return ranges;
}
