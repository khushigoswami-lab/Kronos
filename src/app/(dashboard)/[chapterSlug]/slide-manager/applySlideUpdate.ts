import type { SlideDefinition } from "@/hooks/useSlideDefinitions";

/**
 * Merge the saved slide config back into the locally-tracked slide list.
 *
 * Why this exists: page.tsx tracks `localSlides` separately from the React
 * Query `serverSlides` so drag-drop reorders can stage in-memory before an
 * explicit save. The first time `serverSlides` arrives the page seeds
 * `localSlides` once; after that the SlideContentPanel's save mutation
 * triggers a query invalidation that updates `serverSlides`, but
 * `localSlides` would stay stale and reopening the panel would show the OLD
 * config. This helper applies an individual slide's saved config (and any
 * other field provided) onto the local list, leaving order, isEnabled
 * staging changes etc. untouched.
 *
 * Returns the SAME reference when there is no list (null) so React state
 * setters don't get a spurious update.
 */
export function applySlideUpdate(
  prev: SlideDefinition[] | null,
  update: Pick<SlideDefinition, "id"> & Partial<SlideDefinition>,
): SlideDefinition[] | null {
  if (!prev) return prev;
  let mutated = false;
  const next = prev.map((s) => {
    if (s.id !== update.id) return s;
    mutated = true;
    return { ...s, ...update };
  });
  // Preserve reference identity when nothing matched (defensive — id mismatch
  // shouldn't normally happen, but avoids an unnecessary re-render).
  return mutated ? next : prev;
}
