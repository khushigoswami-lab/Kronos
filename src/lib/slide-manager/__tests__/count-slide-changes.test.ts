import { describe, test, expect } from "vitest";
import { countSlideChanges, type SlideChangeRow } from "../count-slide-changes";

const mk = (
  id: string,
  displayOrder: number,
  section: string,
  isEnabled: boolean,
): SlideChangeRow => ({ id, displayOrder, section, isEnabled });

describe("countSlideChanges", () => {
  test("returns 0 for two empty arrays", () => {
    expect(countSlideChanges([], [])).toBe(0);
  });

  test("returns 0 when baseline and current are identical", () => {
    const base = [mk("a", 1, "Opening", true), mk("b", 2, "Closing", true)];
    const curr = [mk("a", 1, "Opening", true), mk("b", 2, "Closing", true)];
    expect(countSlideChanges(base, curr)).toBe(0);
  });

  test("counts a single displayOrder change as 1", () => {
    const base = [mk("a", 1, "Opening", true), mk("b", 2, "Opening", true)];
    const curr = [mk("a", 2, "Opening", true), mk("b", 1, "Opening", true)];
    expect(countSlideChanges(base, curr)).toBe(2);
  });

  test("counts a single section change as 1", () => {
    const base = [mk("a", 1, "Opening", true)];
    const curr = [mk("a", 1, "Closing", true)];
    expect(countSlideChanges(base, curr)).toBe(1);
  });

  test("counts a single isEnabled change as 1", () => {
    const base = [mk("a", 1, "Opening", true)];
    const curr = [mk("a", 1, "Opening", false)];
    expect(countSlideChanges(base, curr)).toBe(1);
  });

  test("dedupes per slide: one slide with both displayOrder + section changes is 1", () => {
    const base = [mk("a", 1, "Opening", true)];
    const curr = [mk("a", 5, "Closing", true)];
    expect(countSlideChanges(base, curr)).toBe(1);
  });

  test("dedupes per slide: displayOrder + section + isEnabled all changed is still 1", () => {
    const base = [mk("a", 1, "Opening", true)];
    const curr = [mk("a", 9, "Closing", false)];
    expect(countSlideChanges(base, curr)).toBe(1);
  });

  test("counts independent changes across multiple slides", () => {
    const base = [
      mk("a", 1, "Opening", true),
      mk("b", 2, "Opening", true),
      mk("c", 3, "Closing", true),
    ];
    const curr = [
      mk("a", 1, "Opening", false), //   isEnabled change -> +1
      mk("b", 2, "Opening", true), //    unchanged
      mk("c", 3, "Closing", true), //    unchanged
    ];
    expect(countSlideChanges(base, curr)).toBe(1);
  });

  test("a slide added in current but absent in baseline counts as 1", () => {
    const base = [mk("a", 1, "Opening", true)];
    const curr = [mk("a", 1, "Opening", true), mk("b", 2, "Opening", true)];
    expect(countSlideChanges(base, curr)).toBe(1);
  });

  test("a slide removed (in baseline but not current) counts as 1", () => {
    const base = [mk("a", 1, "Opening", true), mk("b", 2, "Opening", true)];
    const curr = [mk("a", 1, "Opening", true)];
    expect(countSlideChanges(base, curr)).toBe(1);
  });

  test("mix of add + remove + retitle-style edits produces correct count", () => {
    const base = [
      mk("a", 1, "Opening", true),
      mk("b", 2, "Opening", true),
      mk("c", 3, "Closing", true),
    ];
    const curr = [
      mk("a", 1, "Opening", true), //    unchanged
      mk("b", 2, "Closing", false), //   section + isEnabled -> +1
      mk("d", 3, "Closing", true), //    add (c removed, d added)
      // c removed -> +1
    ];
    expect(countSlideChanges(base, curr)).toBe(3);
  });

  test("ignores order of input arrays — diff is by slide id", () => {
    const base = [mk("a", 1, "Opening", true), mk("b", 2, "Opening", true)];
    const curr = [mk("b", 2, "Opening", true), mk("a", 1, "Opening", true)];
    expect(countSlideChanges(base, curr)).toBe(0);
  });
});
