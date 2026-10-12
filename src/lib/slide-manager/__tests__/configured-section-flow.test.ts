import { describe, expect, it } from "vitest";
import { flattenIntoSectionBlocks } from "../section-flatten";
import { buildHandleMoveSlide } from "../section-block-handlers";

describe("chapter section flow", () => {
  it("follows configured sections, preserving alphabetical orphan groups and within-section order", () => {
    const rows = [
      { id: "o2", section: "Opening", displayOrder: 5 },
      { id: "z", section: "Z custom", displayOrder: 1 },
      { id: "o1", section: "Opening", displayOrder: 3 },
      { id: "c", section: "Closing", displayOrder: 4 },
      { id: "a", section: "A custom", displayOrder: 2 },
    ];
    expect(flattenIntoSectionBlocks(rows, ["Closing", "Opening"]).map(s => s.id)).toEqual(["c", "o1", "o2", "a", "z"]);
  });

  it("move-to-section appends to the target in the chapter's configured flow", () => {
    let rows = [
      { id: "c", section: "Closing", displayOrder: 1 },
      { id: "o1", section: "Opening", displayOrder: 2 },
      { id: "o2", section: "Opening", displayOrder: 3 },
    ];
    const move = buildHandleMoveSlide({
      getSlides: () => rows, setSlides: next => { rows = next; },
      setHasUnsavedChanges: () => {}, toastSuccess: () => {},
      configuredSections: ["Closing", "Opening"],
    });
    move("o1", "Closing");
    expect(rows.map(s => [s.id, s.section, s.displayOrder])).toEqual([
      ["c", "Closing", 1], ["o1", "Closing", 2], ["o2", "Opening", 3],
    ]);
  });
});
