import { SLIDE_SECTIONS } from "@/lib/ppt-slides";

export interface GroupedSection<T> {
  section: string;
  slides: T[];
  isOrphan: boolean;
}

export interface GroupSlidesOptions {
  configuredSections?: string[];
  includeEmptySections?: boolean;
}

/**
 * Group slides into section render groups using chapter's configured section flow
 * (or canonical SLIDE_SECTIONS order if not customized).
 *
 * - When includeEmptySections is true (e.g. viewing all slides without active filter),
 *   configured sections are retained even with 0 slides so chapters can populate or delete them.
 * - When includeEmptySections is false (e.g. active text search or type filter),
 *   empty sections are omitted to keep filtered results compact.
 * - Any slide assigned to a section not in configuredSections is placed under orphans.
 */
export function groupSlidesBySection<
  T extends { section: string },
>(
  slides: T[],
  options?: GroupSlidesOptions | string[],
): GroupedSection<T>[] {
  const configuredSections = Array.isArray(options)
    ? options
    : options?.configuredSections;
  const includeEmptySections = Array.isArray(options)
    ? false
    : Boolean(options?.includeEmptySections);

  const effectiveSections =
    configuredSections && configuredSections.length > 0
      ? configuredSections
      : [...SLIDE_SECTIONS];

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

  for (const sec of effectiveSections) {
    const arr = map.get(sec) ?? [];
    if (arr.length > 0 || includeEmptySections) {
      out.push({ section: sec, slides: arr, isOrphan: false });
    }
  }

  const configuredSet = new Set(effectiveSections);
  const orphanSecs = [...map.keys()]
    .filter((s) => !configuredSet.has(s))
    .sort();
  for (const sec of orphanSecs) {
    out.push({ section: sec, slides: map.get(sec)!, isOrphan: true });
  }

  return out;
}
