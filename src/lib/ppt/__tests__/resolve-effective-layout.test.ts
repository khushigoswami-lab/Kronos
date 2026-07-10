import { describe, it, expect } from "vitest";
import { resolveEffectiveLayout } from "../resolve-effective-layout";

describe("resolveEffectiveLayout", () => {
  const doc = (id: string) => ({ version: 1 as const, size: { w: 13.333 as const, h: 7.5 as const, unit: "in" as const }, background: { type: "color" as const, value: id }, elements: [], slots: [] });

  it("prefers the slide override when present", () => {
    const result = resolveEffectiveLayout({ slideOverrideDocument: doc("#111111"), chapterActiveSnapshot: doc("#222222") });
    expect(result.source).toBe("slide-override");
    expect(result.document?.background).toEqual({ type: "color", value: "#111111" });
  });

  it("falls back to the chapter active snapshot when no slide override", () => {
    const result = resolveEffectiveLayout({ slideOverrideDocument: null, chapterActiveSnapshot: doc("#222222") });
    expect(result.source).toBe("chapter-active");
  });

  it("resolves to true blank when neither exists", () => {
    const result = resolveEffectiveLayout({ slideOverrideDocument: null, chapterActiveSnapshot: null });
    expect(result.source).toBe("blank");
    expect(result.document).toBeNull();
  });
});
