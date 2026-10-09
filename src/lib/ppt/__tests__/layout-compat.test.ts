import { describe, expect, it } from "vitest";
import { isLayoutCompatible } from "../layout-compat";
import type { MasterLayoutDocument } from "../master-layout";

function document(templateKey: string, slots: Array<{ name: string }> = []): MasterLayoutDocument {
  return {
    version: 1,
    size: { w: 13.333, h: 7.5, unit: "in" },
    background: { type: "theme" },
    elements: [],
    templateKey,
    slots: slots.map((slot) => ({
      id: slot.name,
      name: slot.name,
      kind: "body",
      bbox: { x: 1, y: 1, w: 1, h: 1 },
    })),
  } as MasterLayoutDocument;
}

describe("isLayoutCompatible", () => {
  it.each([
    ["title_only", "title_only"],
    ["stats", "stats"],
    ["stats", "big_value"],
    ["external_pptx", "external_pptx"],
  ])("accepts the renderer-supported %s -> %s layout pair", (slideTemplateKey, layoutTemplateKey) => {
    expect(isLayoutCompatible(slideTemplateKey, document(layoutTemplateKey))).toBe(true);
  });

  it("rejects the title-only snapshot linked to an external presentation", () => {
    expect(isLayoutCompatible("external_pptx", document("title_only"))).toBe(false);
  });

  it("rejects the external-presentation starter layout because its title slot has no renderer capability", () => {
    expect(isLayoutCompatible("external_pptx", document("external_pptx", [{ name: "title" }]))).toBe(false);
  });

  it("rejects slots that the selected renderer cannot bind", () => {
    expect(isLayoutCompatible("big_value", document("big_value", [{ name: "photo" }]))).toBe(false);
  });
});
