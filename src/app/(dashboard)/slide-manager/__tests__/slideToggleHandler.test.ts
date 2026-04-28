import { describe, it, expect, vi } from "vitest";

import { buildSlideToggleHandler } from "../slideToggleHandler";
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

describe("buildSlideToggleHandler", () => {
  it("calls updateSlideAsync immediately when toggled (no explicit save needed)", async () => {
    const slides = [makeSlide({ id: "a", isEnabled: true })];
    const setSlides = vi.fn();
    const updateSlideAsync = vi.fn().mockResolvedValue({});
    const handle = buildSlideToggleHandler({ slides, setSlides, updateSlideAsync });

    await handle("a", false);

    expect(updateSlideAsync).toHaveBeenCalledTimes(1);
    expect(updateSlideAsync).toHaveBeenCalledWith({ slideId: "a", isEnabled: false });
  });

  it("optimistically updates local state before awaiting the API", async () => {
    const slides = [makeSlide({ id: "a", isEnabled: true })];
    const setSlides = vi.fn();
    let resolveUpdate: (v: unknown) => void = () => {};
    const updateSlideAsync = vi.fn(
      () => new Promise((resolve) => {
        resolveUpdate = resolve;
      }),
    );
    const handle = buildSlideToggleHandler({ slides, setSlides, updateSlideAsync });

    const pending = handle("a", false);
    // Optimistic call must have happened before the awaited promise resolves.
    expect(setSlides).toHaveBeenCalledTimes(1);
    const optimistic = setSlides.mock.calls[0][0] as SlideDefinition[];
    expect(optimistic[0].isEnabled).toBe(false);

    resolveUpdate({});
    await pending;

    // No rollback after success.
    expect(setSlides).toHaveBeenCalledTimes(1);
  });

  it("rolls back local state when the API call fails", async () => {
    const original = [makeSlide({ id: "a", isEnabled: true })];
    const setSlides = vi.fn();
    const updateSlideAsync = vi.fn().mockRejectedValue(new Error("boom"));
    const onError = vi.fn();
    const handle = buildSlideToggleHandler({
      slides: original,
      setSlides,
      updateSlideAsync,
      onError,
    });

    await handle("a", false);

    // First call: optimistic. Second call: rollback to original.
    expect(setSlides).toHaveBeenCalledTimes(2);
    expect(setSlides.mock.calls[1][0]).toBe(original);
    expect(onError).toHaveBeenCalledTimes(1);
  });

  it("is a no-op when there is no current slide list", async () => {
    const setSlides = vi.fn();
    const updateSlideAsync = vi.fn();
    const handle = buildSlideToggleHandler({
      slides: null,
      setSlides,
      updateSlideAsync,
    });

    await handle("a", false);

    expect(setSlides).not.toHaveBeenCalled();
    expect(updateSlideAsync).not.toHaveBeenCalled();
  });

  it("only changes the targeted slide in optimistic state", async () => {
    const slides = [
      makeSlide({ id: "a", isEnabled: true }),
      makeSlide({ id: "b", isEnabled: true }),
    ];
    const setSlides = vi.fn();
    const updateSlideAsync = vi.fn().mockResolvedValue({});
    const handle = buildSlideToggleHandler({ slides, setSlides, updateSlideAsync });

    await handle("b", false);

    const optimistic = setSlides.mock.calls[0][0] as SlideDefinition[];
    expect(optimistic.find((s) => s.id === "a")!.isEnabled).toBe(true);
    expect(optimistic.find((s) => s.id === "b")!.isEnabled).toBe(false);
  });
});
