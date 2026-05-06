import { SLIDE_SECTIONS } from "@/lib/ppt-slides";

/**
 * Map of canonical section -> rank for O(1) lookup. Used to detect orphan
 * sections (rank === undefined) and to drive ordering.
 */
const sectionRank = new Map<string, number>(
  SLIDE_SECTIONS.map((s, i) => [s, i]),
);

/**
 * R9 / M29 — "section-block enforcement" pure flattener.
 *
 * Given a list of slides that may have arbitrary section interleaving,
 * return a NEW array where:
 *   1. All slides in canonical-section i appear contiguously before
 *      canonical-section i+1.
 *   2. Within each section, slides keep their input displayOrder ordering.
 *   3. Orphan sections (slides whose `section` is NOT in SLIDE_SECTIONS)
 *      appear AFTER all canonical sections, sorted alphabetically by
 *      section name. Within an orphan section the input displayOrder order
 *      is preserved.
 *
 * Note: this helper does NOT renumber displayOrder — callers (handleDragEnd,
 * handleMoveSlide) re-emit `displayOrder = i + 1` after flattening so the
 * persisted state remains a contiguous sequence.
 *
 * Pure: no side effects, no React, no DB. Idempotent — re-running on a
 * section-clean input yields the same id ordering.
 */
export function flattenIntoSectionBlocks<
  T extends { id: string; section: string; displayOrder: number },
>(slides: T[]): T[] {
  // Group slides by section. Map iteration order is insertion order — we
  // don't rely on that for canonical sections (we walk SLIDE_SECTIONS
  // explicitly), but we sort orphans alphabetically below for determinism.
  const groups = new Map<string, T[]>();
  for (const slide of slides) {
    let arr = groups.get(slide.section);
    if (!arr) {
      arr = [];
      groups.set(slide.section, arr);
    }
    arr.push(slide);
  }
  for (const arr of groups.values()) {
    arr.sort((a, b) => a.displayOrder - b.displayOrder);
  }

  const out: T[] = [];

  // Canonical sections first, in canonical order. Empty sections are
  // simply skipped — they take up no space in the flattened output.
  for (const sec of SLIDE_SECTIONS) {
    const arr = groups.get(sec);
    if (arr && arr.length > 0) out.push(...arr);
  }

  // Orphan sections last, alphabetical. Sorted-by-section keeps the output
  // stable regardless of insertion order, which makes the helper genuinely
  // idempotent (Map insertion order is non-deterministic across runs that
  // see different upstream data).
  const orphanSecs = [...groups.keys()]
    .filter((s) => !sectionRank.has(s))
    .sort();
  for (const sec of orphanSecs) {
    out.push(...groups.get(sec)!);
  }

  return out;
}
