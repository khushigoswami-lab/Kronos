import type { SlideDefinition } from "@/hooks/useSlideDefinitions";
import { computeLayoutRevision } from "@/lib/slide-manager/layout-revision";

/** Same fields as the layout GET; archived definitions never enter its snapshot. */
export function layoutFixture(rows: SlideDefinition[], names: string[], revision?: string) {
  const snapshot = {
    definitions: rows.filter(row => !row.isArchived).map(({ id, displayOrder, isEnabled, section }) => ({ id, displayOrder, isEnabled, section })),
    sections: names.map((name, order) => ({ id: name, order, name })),
  };
  return { ...snapshot, revision: revision ?? computeLayoutRevision(snapshot.definitions, snapshot.sections) };
}
