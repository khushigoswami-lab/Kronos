import { SLIDE_SECTIONS } from "@/lib/ppt-slides";

export interface GroupedSection<T> {
  section: string;
  slides: T[];
  isOrphan: boolean;
}

/**
 * R9 / M29 — group filtered slides into section render groups, iterating
 * the canonical SLIDE_SECTIONS order. Empty canonical sections are
 * dropped (no header rendered for "Templates" if the chapter has no
 * Templates slides). Orphan sections — slides whose `section` is not in
 * the canonical list — appear LAST, sorted alphabetically, and are
 * marked `isOrphan: true` so the UI can decorate the header (e.g.
 * "<section> (orphan)").
 */
export function groupSlidesBySection<
  T extends { section: string },
>(slides: T[]): GroupedSection<T>[] {
  const map = new Map<string, T[]>();
  for (const slide of slides) {
    let arr = map.get(slide.section);
    if (!arr) {
      arr = [];
      map.set(slide.section, arr);
    }
    arr.push(slide);
  }

  const out: GroupedSection<T>[] = [];

  for (const sec of SLIDE_SECTIONS) {
    const arr = map.get(sec);
    if (arr && arr.length > 0) {
      out.push({ section: sec, slides: arr, isOrphan: false });
    }
  }

  const orphanSecs = [...map.keys()]
    .filter(
      (s) =>
        !SLIDE_SECTIONS.includes(s as (typeof SLIDE_SECTIONS)[number]),
    )
    .sort();
  for (const sec of orphanSecs) {
    out.push({ section: sec, slides: map.get(sec)!, isOrphan: true });
  }

  return out;
}
