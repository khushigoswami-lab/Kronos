export interface SlideChangeRow {
  id: string;
  displayOrder: number;
  section: string;
  isEnabled: boolean;
}

/**
 * Count slide-level differences between the server baseline and the current
 * working set. Used by the /slide-manager sticky save bar to show
 * "N unsaved change(s)".
 *
 * Each slide that differs in any tracked field (displayOrder, section,
 * isEnabled) counts as exactly one change, no matter how many fields on it
 * differ. A slide added in `current` but absent from `baseline` counts as one
 * change; a slide removed (in baseline but not current) likewise counts as
 * one change.
 */
export function countSlideChanges(
  baseline: ReadonlyArray<SlideChangeRow>,
  current: ReadonlyArray<SlideChangeRow>,
): number {
  const baselineMap = new Map(baseline.map((s) => [s.id, s]));
  const currentMap = new Map(current.map((s) => [s.id, s]));

  let changes = 0;

  for (const [id, curr] of currentMap) {
    const base = baselineMap.get(id);
    if (!base) {
      changes += 1;
      continue;
    }
    if (
      base.displayOrder !== curr.displayOrder ||
      base.section !== curr.section ||
      base.isEnabled !== curr.isEnabled
    ) {
      changes += 1;
    }
  }

  for (const id of baselineMap.keys()) {
    if (!currentMap.has(id)) changes += 1;
  }

  return changes;
}
