import { describe, expect, it } from "vitest";
import type { SlideDefinition } from "@/hooks/useSlideDefinitions";
import { resolveSlideForEdit } from "../edit-link";

function slide(id: string, extra: Partial<SlideDefinition> = {}): SlideDefinition {
  return {
    id, chapterId: "chapter", slideKey: id, label: id, slideType: "DATA_DRIVEN",
    section: "Stats", templateKey: "stats", displayOrder: 28, isEnabled: true,
    isCustom: false, masterLayoutId: null, config: {}, ...extra,
  };
}

describe("stats edit link resolution", () => {
  it.each(["slide_28_global_stats", "slide_29_india_stats"])("resolves exact bookmark %s", (key) => {
    const target = slide(key);
    expect(resolveSlideForEdit([target], key)).toBe(target);
  });
  it("waits safely for async data and rejects unknown or absent keys", () => {
    expect(resolveSlideForEdit(undefined, "slide_28_global_stats")).toBeNull();
    expect(resolveSlideForEdit(null, "slide_28_global_stats")).toBeNull();
    expect(resolveSlideForEdit([], "slide_28_global_stats")).toBeNull();
    expect(resolveSlideForEdit([slide("global")], null)).toBeNull();
    expect(resolveSlideForEdit([slide("global")], "glob")).toBeNull();
  });
  it("resolves copy chains to the original even without expanded copyOf metadata", () => {
    const original = slide("original");
    const copy = slide("copy", { copyOfSlideId: "original" });
    const nextCopy = slide("next-copy", { copyOfSlideId: "copy" });
    expect(resolveSlideForEdit([original, copy, nextCopy], "next-copy")).toBe(original);
  });
  it("never falls back to an editable copy when the original is absent", () => {
    expect(resolveSlideForEdit([slide("copy", { copyOfSlideId: "missing" })], "copy")).toBeNull();
  });
  it("rejects cycles and mismatched original metadata", () => {
    const a = slide("a", { copyOfSlideId: "b" });
    const b = slide("b", { copyOfSlideId: "a" });
    expect(resolveSlideForEdit([a, b], "a")).toBeNull();
    expect(resolveSlideForEdit([slide("copy", { copyOfSlideId: "original", copyOf: {
      id: "other", slideKey: "other", label: "Other", section: "Stats", displayOrder: 29,
    } }), slide("original"), slide("other")], "copy")).toBeNull();
  });
  it("rejects cross-chapter originals and content that cannot be edited here", () => {
    expect(resolveSlideForEdit([slide("copy", { copyOfSlideId: "original" }),
      slide("original", { chapterId: "other" })], "copy")).toBeNull();
    expect(resolveSlideForEdit([slide("rules", { slideType: "RULES_BASED" })], "rules")).toBeNull();
  });
});
