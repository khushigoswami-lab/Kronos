import { describe, it, expect } from "vitest";
import { applySlideUpdate } from "../applySlideUpdate";
import type { SlideDefinition } from "@/hooks/useSlideDefinitions";

function makeSlide(overrides: Partial<SlideDefinition> = {}): SlideDefinition {
  return {
    id: overrides.id ?? "slide-1",
    chapterId: overrides.chapterId ?? "chapter-1",
    slideKey: overrides.slideKey ?? "slide_01_welcome",
    label: overrides.label ?? "Welcome",
    slideType: overrides.slideType ?? "DATA_DRIVEN",
    section: overrides.section ?? "Opening",
    templateKey: overrides.templateKey ?? "welcome",
    displayOrder: overrides.displayOrder ?? 1,
    isEnabled: overrides.isEnabled ?? true,
    isCustom: overrides.isCustom ?? false,
    config: overrides.config ?? {},
  } as SlideDefinition;
}

describe("applySlideUpdate", () => {
  it("merges the saved config onto the matching slide id", () => {
    const slides = [
      makeSlide({ id: "a", config: { title: "old A" } }),
      makeSlide({ id: "b", config: { title: "old B" } }),
    ];
    const next = applySlideUpdate(slides, { id: "b", config: { title: "new B" } });
    expect(next).not.toBeNull();
    expect(next![0].config).toEqual({ title: "old A" });
    expect(next![1].config).toEqual({ title: "new B" });
  });

  it("leaves untargeted slides untouched (referential identity)", () => {
    const slideA = makeSlide({ id: "a", config: { title: "A" } });
    const slideB = makeSlide({ id: "b", config: { title: "B" } });
    const next = applySlideUpdate([slideA, slideB], {
      id: "b",
      config: { title: "B-new" },
    });
    expect(next![0]).toBe(slideA); // same reference
    expect(next![1]).not.toBe(slideB); // changed
  });

  it("returns the same list reference when no slide matches the id", () => {
    const slides = [makeSlide({ id: "a" })];
    const next = applySlideUpdate(slides, { id: "ghost", config: { x: 1 } });
    expect(next).toBe(slides);
  });

  it("returns null when prev is null", () => {
    const next = applySlideUpdate(null, { id: "a", config: {} });
    expect(next).toBeNull();
  });

  it("can update fields other than config (e.g. label)", () => {
    const slides = [makeSlide({ id: "a", label: "Old" })];
    const next = applySlideUpdate(slides, { id: "a", label: "New" });
    expect(next![0].label).toBe("New");
  });

  it("does NOT clobber unrelated fields on the targeted slide", () => {
    const slides = [
      makeSlide({
        id: "a",
        label: "Welcome",
        isEnabled: false, // user has unsaved enable-toggle locally
        displayOrder: 99, // user has unsaved drag-reorder locally
        config: { title: "old" },
      }),
    ];
    const next = applySlideUpdate(slides, { id: "a", config: { title: "new" } });
    expect(next![0]).toMatchObject({
      isEnabled: false,
      displayOrder: 99,
      config: { title: "new" },
    });
  });
});
