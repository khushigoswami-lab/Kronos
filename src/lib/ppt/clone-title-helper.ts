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
export function deriveCloneTitle(label?: string | null): string {
  return (label ?? "").replace(/\s*\(Copy\)\s*$/, "");
}
