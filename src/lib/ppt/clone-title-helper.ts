// M19 — derive a sensible title default for cloned custom slides.
//
// The slide-clone API appends " (Copy)" to the parent slide's `label` so the
// UI can distinguish clones from their source. When that label gets used as
// the rendered slide's title, the trailing " (Copy)" leaks into the deck.
// Strip the most-recent " (Copy)" suffix only — multiple clones of the same
// source progressively accumulate suffixes (e.g. "X (Copy) (Copy)") and we
// preserve that lineage by stripping just one occurrence.
//
// Empty/null label → empty string (callers can decide on a fallback).
//
// R11 M33: callers in auto-generate/route.ts now gate on `looksLikeClone()`
// so the renderer's empty-title default takes precedence for non-clone
// custom slides. The clone/route.ts handler still calls deriveCloneTitle
// directly as the fallback for cloned slides whose source has no
// config.title — that flow IS clone-specific by definition.
export function deriveCloneTitle(label?: string | null): string {
  return (label ?? "").replace(/\s*\(Copy\)\s*$/, "");
}

/**
 * R11 M33 — true if the label looks like the slide-clone API generated it
 * (ends in `(Copy)` with optional surrounding whitespace). Use this as a
 * guard in callers (e.g. auto-generate/route.ts) that should ONLY derive
 * a title for genuine clones, not for fresh user-created custom slides.
 */
export function looksLikeClone(label?: string | null): boolean {
  return /\s*\(Copy\)\s*$/.test(label ?? "");
}
