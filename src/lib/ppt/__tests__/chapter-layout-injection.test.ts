import { describe, it, expect } from "vitest";
import {
  injectChapterLayouts,
  resolveChapterSlideLayouts,
  type ChapterLayoutInjectionContext,
} from "../chapter-layout-injection";
import { getPptLayoutPresetDocument } from "../layout-options";
import type { MasterLayoutDocument } from "../master-layout";

const blankDoc: MasterLayoutDocument = {
  version: 1,
  size: { w: 13.333, h: 7.5, unit: "in" },
  background: { type: "color", value: "#FFFFFF" },
  elements: [],
  slots: [],
};

function makeContext(overrides: Partial<ChapterLayoutInjectionContext> = {}): ChapterLayoutInjectionContext {
  return {
    chapterId: "chapter-1",
    kronosChapterId: "kronos-1",
    pptLayoutOption: "CUSTOM",
    activeLayoutSnapshot: blankDoc,
    slideDefs: [
      { slideKey: "slide_a", templateKey: "welcome", label: "Welcome", masterLayoutId: null },
    ],
    masterLayouts: [],
    ...overrides,
  };
}

describe("resolveChapterSlideLayouts", () => {
  it("CUSTOM resolves slides to the active snapshot", () => {
    const result = resolveChapterSlideLayouts(makeContext(), []);
    expect(result.resolvedLayouts).toEqual({ slide_a: blankDoc });
  });

  it("a concrete preset overrides the snapshot for slides without an override", () => {
    const result = resolveChapterSlideLayouts(
      makeContext({ pptLayoutOption: "EXECUTIVE_VIEW" }),
      [],
    );
    expect(result.resolvedLayouts.slide_a).toEqual(getPptLayoutPresetDocument("EXECUTIVE_VIEW"));
  });

  it("per-slide override wins over the preset", () => {
    const overrideDoc: MasterLayoutDocument = {
      ...blankDoc,
      background: { type: "color", value: "#123456" },
    };
    const result = resolveChapterSlideLayouts(
      makeContext({
        pptLayoutOption: "EXECUTIVE_VIEW",
        slideDefs: [{ slideKey: "slide_a", templateKey: "welcome", label: "Welcome", masterLayoutId: "layout-1" }],
        masterLayouts: [{ id: "layout-1", name: "My Layout", document: overrideDoc }],
      }),
      [],
    );
    expect(result.resolvedLayouts.slide_a).toEqual(overrideDoc);
  });

  it("builds assetLookup only for assets referenced by resolved documents", () => {
    const docWithImage: MasterLayoutDocument = {
      ...blankDoc,
      background: { type: "image", assetId: "asset-1", fit: "cover" },
    };
    const result = resolveChapterSlideLayouts(
      makeContext({
        activeLayoutSnapshot: docWithImage,
      }),
      [
        { id: "asset-1", chapterId: "chapter-1", filename: "a1.png" },
        { id: "asset-2", chapterId: "chapter-1", filename: "a2.png" },
      ],
    );
    // buildLayoutAssetLookup always includes the static seed-asset entries;
    // the important contract is that referenced assets resolve and
    // unreferenced assets do not.
    expect(result.assetLookup["asset-1"]).toBeTruthy();
    expect(result.assetLookup["asset-2"]).toBeUndefined();
  });
});

describe("injectChapterLayouts", () => {
  const resolution = { resolvedLayouts: { slide_a: blankDoc }, assetLookup: {} };

  it("injects chapter identity + layouts for a non-Kronos chapter", () => {
    const out = injectChapterLayouts({
      body: { slides: {} },
      chapterId: "chapter-1",
      kronosChapterId: "kronos-1",
      resolution,
    });
    expect(out).not.toBe({ slides: {} });
    expect(out.chapter_id).toBe("chapter-1");
    expect(out.kronos_chapter_id).toBe("kronos-1");
    expect(out.resolved_layouts).toEqual({ slide_a: blankDoc });
  });

  it("leaves the payload untouched for the Kronos chapter itself", () => {
    const body = { slides: { x: 1 }, enabled: {} };
    const out = injectChapterLayouts({
      body,
      chapterId: "kronos-1",
      kronosChapterId: "kronos-1",
      resolution,
    });
    expect(out).toBe(body);
    expect(out).not.toHaveProperty("chapter_id");
    expect(out).not.toHaveProperty("resolved_layouts");
  });

  it("injects with kronosChapterId absent (env unset)", () => {
    const out = injectChapterLayouts({
      body: {},
      chapterId: "chapter-1",
      kronosChapterId: null,
      resolution,
    });
    expect(out.chapter_id).toBe("chapter-1");
    expect(out).not.toHaveProperty("kronos_chapter_id");
  });

  it("omits empty resolution maps", () => {
    const out = injectChapterLayouts({
      body: {},
      chapterId: "chapter-1",
      kronosChapterId: null,
      resolution: { resolvedLayouts: {}, assetLookup: {} },
    });
    expect(out.chapter_id).toBe("chapter-1");
    expect(out).not.toHaveProperty("resolved_layouts");
    expect(out).not.toHaveProperty("asset_lookup");
  });

  it("does not mutate the input body", () => {
    const body = { slides: {} };
    injectChapterLayouts({
      body,
      chapterId: "chapter-1",
      kronosChapterId: "kronos-1",
      resolution,
    });
    expect(body).toEqual({ slides: {} });
  });
});
