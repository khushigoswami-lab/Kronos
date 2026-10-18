import type { SlideDefinition } from "@/hooks/useSlideDefinitions";

/** Same fields as the layout GET; archived definitions never enter its snapshot. */
export function layoutFixture(rows: SlideDefinition[], names: string[], revision = "fixture-layout") {
  return {
    definitions: rows.filter(row => !row.isArchived).map(({ id, displayOrder, isEnabled, section }) => ({ id, displayOrder, isEnabled, section })),
    sections: names.map((name, order) => ({ id: name, order, name })),
    revision,
  };
}
