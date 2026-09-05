import { describe, it, expect } from "vitest";
import {
  injectChapterLayouts,
  resolveChapterSlideLayouts,
  type ChapterLayoutInjectionContext,
} from "../chapter-layout-injection";
import type { ChapterThemeBrandFields } from "../chapter-theme-elements";
import { getPptLayoutPresetDocument } from "../layout-options";
import type { MasterLayoutDocument } from "../master-layout";

const blankDoc: MasterLayoutDocument = {
  version: 1,
  size: { w: 13.333, h: 7.5, unit: "in" },
  background: { type: "theme" },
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

function logoOnlyTheme(logoAssetId = "logo-asset-1"): ChapterThemeBrandFields {
  return {
    logoAssetId,
    logoXIn: 0.5,
    logoYIn: 6.0,
    logoWidthIn: 1.5,
    logoOpacity: null,
    logo2AssetId: null,
    logo2XIn: null,
    logo2YIn: null,
    logo2WidthIn: null,
    logo2Opacity: null,
    logos: null,
    headerAssetId: null,
    headerHeightIn: null,
    headerEnabled: false,
    headerOpacity: null,
    footerAssetId: null,
    footerHeightIn: null,
    footerEnabled: false,
    footerOpacity: null,
    bgAssetId: null,
    bgFit: null,
    bgEnabled: false,
    colorPrimary: null,
    colorSecondary: null,
    headerText: null,
    headerTextColor: null,
    headerTextSize: null,
    headerTextBold: false,
    headerTextItalic: false,
    headerTextXIn: null,
    headerTextYIn: null,
    footerText: null,
    footerTextColor: null,
    footerTextSize: null,
    footerTextBold: false,
    footerTextItalic: false,
    footerTextXIn: null,
    footerTextYIn: null,
    timerEnabled: false,
    timerSeconds: null,
    timerXIn: null,
    timerYIn: null,
    timerSizeIn: null,
    timerBgColor: null,
    timerTextColor: null,
    timerBorderRadius: null,
    timerShape: null,
    timerFontFamily: null,
  };
}

describe("resolveChapterSlideLayouts", () => {
  it("CUSTOM resolves slides to the active snapshot", () => {
    const result = resolveChapterSlideLayouts(makeContext(), []);
    expect(result.resolvedLayouts).toEqual({
      slide_a: { ...blankDoc, templateKey: "welcome" },
    });
  });

  it("stamps templateKey from the slide def when the snapshot omits it", () => {
    const result = resolveChapterSlideLayouts(makeContext(), []);
    expect(result.resolvedLayouts.slide_a?.templateKey).toBe("welcome");
  });

  it("a concrete preset overrides the snapshot for slides without an override", () => {
    const result = resolveChapterSlideLayouts(
      makeContext({ pptLayoutOption: "EXECUTIVE_VIEW" }),
      [],
    );
    const preset = getPptLayoutPresetDocument("EXECUTIVE_VIEW");
    expect(result.resolvedLayouts.slide_a).toEqual({
      ...preset!,
      templateKey: preset?.templateKey ?? "welcome",
    });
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
    expect(result.resolvedLayouts.slide_a).toEqual({
      ...overrideDoc,
      templateKey: "welcome",
    });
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

  it("merges chapter theme logo into resolved layouts for non-Kronos chapters", () => {
    const result = resolveChapterSlideLayouts(
      makeContext(),
      [{ id: "logo-asset-1", chapterId: "chapter-1", filename: "logo.png" }],
      {
        chapterTheme: logoOnlyTheme(),
        assetDimensions: { "logo-asset-1": { width: 200, height: 100 } },
      },
    );
    const doc = result.resolvedLayouts.slide_a;
    expect(doc).not.toBeNull();
    const logoEl = doc!.elements.find((e) => e.id === "chapter-theme-logo-0");
    expect(logoEl).toBeDefined();
    expect(logoEl).toMatchObject({
      type: "image",
      assetId: "logo-asset-1",
    });
    expect(result.assetLookup["logo-asset-1"]).toBeTruthy();
  });

  it("skips theme merge for the Kronos chapter (same id as kronosChapterId)", () => {
    const kronosId = "kronos-1";
    const result = resolveChapterSlideLayouts(
      makeContext({ chapterId: kronosId, kronosChapterId: kronosId }),
      [{ id: "logo-asset-1", chapterId: kronosId, filename: "logo.png" }],
      {
        chapterTheme: logoOnlyTheme(),
        assetDimensions: { "logo-asset-1": { width: 200, height: 100 } },
      },
    );
    expect(result.resolvedLayouts.slide_a).toEqual({
      ...blankDoc,
      templateKey: "welcome",
    });
    expect(result.resolvedLayouts.slide_a!.elements).toEqual([]);

    const body = { slides: { x: 1 } };
    const injected = injectChapterLayouts({
      body,
      chapterId: kronosId,
      kronosChapterId: kronosId,
      resolution: result,
    });
    expect(injected).toBe(body);
    expect(injected).not.toHaveProperty("resolved_layouts");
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
