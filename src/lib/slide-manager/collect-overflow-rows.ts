import type { SlideRange } from "@/hooks/useSlideDefinitions";

/**
 * Cap on how many overflow sub-rows (`{slideKey}__2`, `__3`, …) the slide-
 * manager renders below a parent row. Without a cap, slides that paginate
 * across all members (Weekly Presentation, R&T at 69 members) produce 68
 * sub-rows of clutter under a single parent.
 *
 * Parents whose total page count is ≤ this threshold still show every page
 * (e.g. FFF at 2, Power Slot Media at 5). Parents over the threshold show
 * "Slides X–Y" on the parent row and no sub-rows at all.
 */
export const MAX_VISIBLE_PAGES = 6;

export interface OverflowRow {
  key: string;
  range: SlideRange;
}

/**
 * Walks the numbering map for a slide and collects its overflow page entries
 * subject to the MAX_VISIBLE_PAGES guard. Returns an empty array when:
 * - the base range is missing or zero-start (disabled / no rendered output)
 * - total pages > MAX_VISIBLE_PAGES (Weekly Presentation, R&T)
 * - the slide is single-page
 * Stops on the first missing or zero-start entry so gaps in numbering
 * don't accidentally tail-include unrelated overflow keys.
 */
export function collectOverflowRows(
  slideKey: string,
  numbering: Record<string, SlideRange>,
): OverflowRow[] {
  const baseRange = numbering[slideKey];
  if (!baseRange || baseRange.start <= 0) return [];
  const totalPages = baseRange.end - baseRange.start + 1;
  if (totalPages <= 1) return [];
  if (totalPages > MAX_VISIBLE_PAGES) return [];

  const rows: OverflowRow[] = [];
  let page = 2;
  while (true) {
    const overflowKey = `${slideKey}__${page}`;
    const overflowRange = numbering[overflowKey];
    if (!overflowRange || overflowRange.start <= 0) break;
    rows.push({ key: overflowKey, range: overflowRange });
    page++;
  }
  return rows;
}
