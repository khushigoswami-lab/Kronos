import { describe, expect, it } from "vitest";
import { computeLayoutRevision } from "../layout-revision";

const slides = [
  { id: "b", updatedAt: new Date("2026-10-18T00:00:00Z"), displayOrder: 2, isEnabled: false, section: "Two" },
  { id: "a", updatedAt: new Date("2026-10-18T00:00:01Z"), displayOrder: 1, isEnabled: true, section: "One" },
];
const sections = [{ id: "One", order: 0, name: "One" }, { id: "Two", order: 1, name: "Two" }];

describe("layout revision", () => {
  it("is deterministic regardless of input order and does not mutate inputs", () => {
    const before = structuredClone(slides);
    const hash = computeLayoutRevision(slides, sections);
    expect(hash).toMatch(/^[a-f0-9]{64}$/);
    expect(computeLayoutRevision([...slides].reverse(), [...sections].reverse())).toBe(hash);
    expect(slides).toEqual(before);
    expect(computeLayoutRevision(slides.map(s => ({ ...s, updatedAt: s.updatedAt.toISOString() })), sections)).toBe(hash);
  });
  it.each([
    { id: "different" },
    { displayOrder: 3 }, { isEnabled: true }, { section: "Other" },
  ])("changes for each slide field: %j", change => {
    expect(computeLayoutRevision([{ ...slides[0], ...change }, slides[1]], sections))
      .not.toBe(computeLayoutRevision(slides, sections));
  });
  it.each([{ id: "other" }, { order: 3 }, { name: "New name" }])("changes for each section field: %j", change => {
    expect(computeLayoutRevision(slides, [{ ...sections[0], ...change }, sections[1]]))
      .not.toBe(computeLayoutRevision(slides, sections));
  });
  it("changes on membership changes including archives and section removal", () => {
    const hash = computeLayoutRevision(slides, sections);
    expect(computeLayoutRevision(slides.slice(1), sections)).not.toBe(hash);
    expect(computeLayoutRevision(slides, sections.slice(1))).not.toBe(hash);
  });
  it("ignores timestamps and content: layout Save never overwrites the content save path", () => {
    const edited = slides.map(s => ({ ...s, updatedAt: new Date("2026-10-19T00:00:00Z"), label: "Edited", config: { text: "New content" }, masterLayoutId: "new-layout" }));
    expect(computeLayoutRevision(edited, sections)).toBe(computeLayoutRevision(slides, sections));
  });
});
