import { describe, it, expect } from "vitest";
import {
  PPT_LAYOUT_OPTIONS,
  PPT_LAYOUT_OPTION_META,
  pptLayoutOptionSchema,
  getPptLayoutPresetDocument,
  resolveChapterLayoutSource,
  validatePresetDocuments,
} from "../layout-options";
import { masterLayoutDocumentSchema } from "../master-layout";
import type { MasterLayoutDocument } from "../master-layout";

const blankDoc: MasterLayoutDocument = {
  version: 1,
  size: { w: 13.333, h: 7.5, unit: "in" },
  background: { type: "color", value: "#FFFFFF" },
  elements: [],
  slots: [],
};

describe("PPT_LAYOUT_OPTIONS", () => {
  it("exposes exactly the seven spec options in order", () => {
    expect(PPT_LAYOUT_OPTIONS).toEqual([
      "PPT_STANDARD",
      "TRAFFIC_LIGHT_FORMAT",
      "COMPLETE_DASHBOARD",
      "EXECUTIVE_VIEW",
      "MEMBER_VIEW",
      "CHAPTER_SUMMARY",
      "CUSTOM",
    ]);
  });

  it("schema accepts every option value and rejects unknown ones", () => {
    for (const value of PPT_LAYOUT_OPTIONS) {
      expect(pptLayoutOptionSchema.safeParse(value).success).toBe(true);
    }
    expect(pptLayoutOptionSchema.safeParse("ppt_standard").success).toBe(false);
    expect(pptLayoutOptionSchema.safeParse("RANDOM").success).toBe(false);
  });

  it("has UI metadata for every option", () => {
    expect(PPT_LAYOUT_OPTION_META.map((m) => m.value)).toEqual([...PPT_LAYOUT_OPTIONS]);
    for (const meta of PPT_LAYOUT_OPTION_META) {
      expect(meta.label).toBeTruthy();
      expect(meta.description).toBeTruthy();
    }
  });
});

describe("preset documents", () => {
  it("every built-in preset document validates against the shared schema", () => {
    const results = validatePresetDocuments();
    expect(results).toHaveLength(5); // the five concrete presets
    for (const r of results) {
      expect(r.ok, `preset ${r.value} must validate`).toBe(true);
    }
  });

  it("PPT_STANDARD and CUSTOM have no preset document", () => {
    expect(getPptLayoutPresetDocument("PPT_STANDARD")).toBeNull();
    expect(getPptLayoutPresetDocument("CUSTOM")).toBeNull();
  });

  it("concrete presets return distinct documents with chrome elements", () => {
    for (const value of [
      "TRAFFIC_LIGHT_FORMAT",
      "COMPLETE_DASHBOARD",
      "EXECUTIVE_VIEW",
      "MEMBER_VIEW",
      "CHAPTER_SUMMARY",
    ] as const) {
      const doc = getPptLayoutPresetDocument(value);
      expect(doc).not.toBeNull();
      expect(masterLayoutDocumentSchema.safeParse(doc).success).toBe(true);
      expect(doc!.elements.length).toBeGreaterThan(0);
    }
    // Each concrete preset must be visually distinct at the background level.
    const backgrounds = new Set(
      ["TRAFFIC_LIGHT_FORMAT", "COMPLETE_DASHBOARD", "EXECUTIVE_VIEW", "MEMBER_VIEW", "CHAPTER_SUMMARY"].map(
        (v) => {
          const doc = getPptLayoutPresetDocument(v as never);
          return JSON.stringify({
            background: doc!.background,
            chrome: doc!.elements.map((el) => el.id),
          });
        },
      ),
    );
    expect(backgrounds.size).toBe(5);
  });
});

describe("resolveChapterLayoutSource", () => {
  it("CUSTOM keeps the chapter's active snapshot (existing behavior)", () => {
    expect(resolveChapterLayoutSource({ option: "CUSTOM", activeSnapshot: blankDoc })).toEqual(blankDoc);
    expect(resolveChapterLayoutSource({ option: "CUSTOM", activeSnapshot: null })).toBeNull();
  });

  it("missing/unknown option falls back to CUSTOM semantics", () => {
    expect(resolveChapterLayoutSource({ option: undefined, activeSnapshot: blankDoc })).toEqual(blankDoc);
    expect(resolveChapterLayoutSource({ option: null, activeSnapshot: null })).toBeNull();
  });

  it("a concrete preset overrides the active snapshot", () => {
    const exec = getPptLayoutPresetDocument("EXECUTIVE_VIEW");
    expect(resolveChapterLayoutSource({ option: "EXECUTIVE_VIEW", activeSnapshot: blankDoc })).toEqual(exec);
    expect(resolveChapterLayoutSource({ option: "EXECUTIVE_VIEW", activeSnapshot: null })).toEqual(exec);
  });

  it("PPT_STANDARD suppresses the active snapshot (stock look)", () => {
    expect(resolveChapterLayoutSource({ option: "PPT_STANDARD", activeSnapshot: blankDoc })).toBeNull();
  });
});
