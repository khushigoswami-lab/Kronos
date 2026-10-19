import { createHash } from "node:crypto";

type LayoutSlide = {
  id: string;
  displayOrder: number;
  isEnabled: boolean;
  section: string;
};
type LayoutSection = { id: string; order: number; name: string };

/** Pure canonical fingerprint. Callers supply only non-archived definitions.
 * Sections currently live in Chapter.settings as names; their name is their ID.
 * Explicit tuples avoid object-key ordering and delimiter ambiguities.
 * Content has its own save path and is never overwritten by layout Save:
 * timestamps, labels, config and master layouts deliberately do not conflict.
 */
export function computeLayoutRevision(slides: readonly LayoutSlide[], sections: readonly LayoutSection[]): string {
  const byId = <T extends { id: string }>(a: T, b: T) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  const canonical = [
    [...slides].sort(byId).map(s => [s.id, s.displayOrder, s.isEnabled, s.section]),
    [...sections].sort(byId).map(s => [s.id, s.order, s.name]),
  ];
  return createHash("sha256").update(JSON.stringify(canonical)).digest("hex");
}
