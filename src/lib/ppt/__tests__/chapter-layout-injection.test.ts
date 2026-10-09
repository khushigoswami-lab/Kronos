import { describe, it, expect } from "vitest";
import {
  expandLinkedLayoutKeys,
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
    isReferenceChapter: false,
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
  it('copy and overflow layouts follow the root renderer and snapshot, replacing stale copied layouts', () => {
    const rootSnapshot = { ...blankDoc, templateKey: 'multi_person' };
    const result = resolveChapterSlideLayouts(makeContext({
      slideDefs: [
        { id: 'root', chapterId: 'chapter-1', slideKey: 'slide_06_gold_sponsor', templateKey: 'multi_person', label: 'Gold Sponsor', masterLayoutId: null, appliedLayoutSnapshot: rootSnapshot },
        { id: 'copy', chapterId: 'chapter-1', slideKey: 'slide_copy_gold', copyOfSlideId: 'root', templateKey: 'title_only', label: 'Gold Again', masterLayoutId: null, appliedLayoutSnapshot: { ...blankDoc, templateKey: 'title_only' } },
      ],
    }), []);
    expect(result.resolvedLayouts.slide_copy_gold).toEqual(result.resolvedLayouts.slide_06_gold_sponsor);
    expect(result.resolvedLayouts.slide_copy_gold?.templateKey).toBe('multi_person');
    expect(expandLinkedLayoutKeys(result.linkedLayoutKeys, ['slide_copy_gold__2'])).toContain('slide_copy_gold__2');
  });
  it("injects a selected flag-false CUSTOM snapshot", () => {
    const result = resolveChapterSlideLayouts(makeContext(), []);
    expect(result.resolvedLayouts).toEqual({
      slide_a: { ...blankDoc, templateKey: "welcome" },
    });
    expect(result.linkedLayoutKeys).toEqual(["slide_a"]);
    expect(injectChapterLayouts({
      body: { slides: {} },
      chapterId: "chapter-1",
      isReferenceChapter: false,
      resolution: result,
    })).toMatchObject({
      chapter_id: "chapter-1",
      linked_layout_keys: ["slide_a"],
    });
  });

  it("stamps templateKey from the slide def when the snapshot omits it", () => {
    const result = resolveChapterSlideLayouts(makeContext(), []);
    expect(result.resolvedLayouts.slide_a?.templateKey).toBe("welcome");
  });

  it("drops a concrete preset that the welcome renderer cannot bind", () => {
    const result = resolveChapterSlideLayouts(
      makeContext({ pptLayoutOption: "EXECUTIVE_VIEW" }),
      [],
    );
    const preset = getPptLayoutPresetDocument("EXECUTIVE_VIEW");
    expect(preset).not.toBeNull();
    expect(result.resolvedLayouts.slide_a).toBeNull();
    expect(result.linkedLayoutKeys).toEqual([]);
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

  it("keeps an applied slide snapshot when its editable master document changes", () => {
    const appliedDocument: MasterLayoutDocument = {
      ...blankDoc,
      background: { type: "color", value: "#0F766E" },
    };
    const editableDocument: MasterLayoutDocument = {
      ...blankDoc,
      background: { type: "color", value: "#B91C1C" },
    };
    const context = {
      ...makeContext({
        activeLayoutSnapshot: null,
        slideDefs: [{
          slideKey: "slide_a",
          templateKey: "welcome",
          label: "Welcome",
          masterLayoutId: "layout-1",
          appliedLayoutSnapshot: appliedDocument,
        }],
        masterLayouts: [{ id: "layout-1", name: "Welcome", document: editableDocument }],
      }),
    } as unknown as ChapterLayoutInjectionContext;

    const result = resolveChapterSlideLayouts(context, []);

    expect(result.resolvedLayouts.slide_a).toEqual({
      ...appliedDocument,
      templateKey: "welcome",
    });
  });

  it("drops an incompatible external-presentation layout link and keeps the slide on its builtin template", () => {
    const titleOnlyDocument: MasterLayoutDocument = {
      ...blankDoc,
      templateKey: "title_only",
    };
    const result = resolveChapterSlideLayouts(makeContext({
      activeLayoutSnapshot: null,
      slideDefs: [{
        slideKey: "slide_embed",
        templateKey: "external_pptx",
        label: "Embed",
        masterLayoutId: "title-only-layout",
      }],
      masterLayouts: [{ id: "title-only-layout", name: "Title only", document: titleOnlyDocument }],
    }), []);

    expect(result.resolvedLayouts.slide_embed).toBeNull();
    expect(result.linkedLayoutKeys).toEqual([]);
  });

  it("does not override a published chapter snapshot from a matching catalog layout", () => {
    const runtimeDocument: MasterLayoutDocument = {
      ...blankDoc,
      background: { type: "color", value: "#134E4A" },
    };
    const result = resolveChapterSlideLayouts(
      makeContext({
        // A catalog name is only a template lookup once an actual chapter
        // source has been selected. It must never create an implicit source.
        activeLayoutSnapshot: blankDoc,
        slideDefs: [{
          slideKey: "slide_designation",
          templateKey: "title_only",
          effectiveTemplateKey: "sponsor_card",
          label: "Designation",
          masterLayoutId: null,
        }],
        masterLayouts: [{
          id: "sponsor-layout",
          name: "Default — sponsor_card",
          document: runtimeDocument,
        }],
      }),
      [],
    );

    expect(result.resolvedLayouts.slide_designation).toEqual({
      ...blankDoc,
      templateKey: "sponsor_card",
    });
    expect(result.linkedLayoutKeys).toEqual(["slide_designation"]);
  });

  it("marks only an explicit per-slide or selected chapter source as linked", () => {
    const explicitDocument: MasterLayoutDocument = {
      ...blankDoc,
      background: { type: "color", value: "#0F172A" },
    };
    const explicit = resolveChapterSlideLayouts(
      makeContext({
        activeLayoutSnapshot: null,
        slideDefs: [{
          slideKey: "slide_a",
          templateKey: "welcome",
          label: "Welcome",
          masterLayoutId: "layout-explicit",
        }],
        masterLayouts: [{ id: "layout-explicit", name: "Default — welcome", document: explicitDocument }],
      }),
      [],
    );
    const implicit = resolveChapterSlideLayouts(
      makeContext({
        activeLayoutSnapshot: null,
        masterLayouts: [{ id: "layout-implicit", name: "Default — welcome", document: explicitDocument }],
      }),
      [],
    );

    expect(explicit.linkedLayoutKeys).toEqual(["slide_a"]);
    expect(implicit.linkedLayoutKeys).toEqual([]);
    expect(implicit.resolvedLayouts.slide_a).toBeNull();
  });

  it("keeps a flag-false CUSTOM deck untouched until an explicit link is selected, then restores that state after unlinking", () => {
    const catalogDocument: MasterLayoutDocument = {
      ...blankDoc,
      background: { type: "color", value: "#155E75" },
    };
    const base = makeContext({
      isReferenceChapter: false,
      pptLayoutOption: "CUSTOM",
      activeLayoutSnapshot: null,
      masterLayouts: [{ id: "layout-a", name: "Default — welcome", document: catalogDocument }],
    });

    const initial = resolveChapterSlideLayouts(base, []);
    const originalBody = { slides: { welcome: {} } };
    expect(initial.resolvedLayouts.slide_a).toBeNull();
    expect(initial.linkedLayoutKeys).toEqual([]);
    expect(injectChapterLayouts({
      body: originalBody,
      chapterId: "chapter-1",
      isReferenceChapter: false,
      resolution: initial,
    })).toBe(originalBody);

    const selected = resolveChapterSlideLayouts({
      ...base,
      slideDefs: [{ ...base.slideDefs[0], masterLayoutId: "layout-a" }],
    }, []);
    expect(selected.resolvedLayouts.slide_a).toEqual({
      ...catalogDocument,
      templateKey: "welcome",
    });
    expect(selected.linkedLayoutKeys).toEqual(["slide_a"]);

    const restored = resolveChapterSlideLayouts(base, []);
    expect(restored.resolvedLayouts.slide_a).toBeNull();
    expect(restored.linkedLayoutKeys).toEqual([]);
    expect(injectChapterLayouts({
      body: originalBody,
      chapterId: "chapter-1",
      isReferenceChapter: false,
      resolution: restored,
    })).toBe(originalBody);
  });

  it("uses the selected active master when its snapshot has not been materialized", () => {
    const activeDocument: MasterLayoutDocument = {
      ...blankDoc,
      background: { type: "color", value: "#7C2D12" },
    };
    const result = resolveChapterSlideLayouts(
      makeContext({
        activeLayoutSnapshot: null,
        activeMasterLayoutId: "active-layout",
        masterLayouts: [{ id: "active-layout", name: "Applied", document: activeDocument }],
      }),
      [],
    );

    expect(result.resolvedLayouts.slide_a).toEqual({
      ...activeDocument,
      templateKey: "welcome",
    });
    expect(result.linkedLayoutKeys).toEqual(["slide_a"]);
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

  it("merges managed reference layouts while retaining the legacy reference bypass", () => {
    const kronosId = "kronos-managed";
    const managedDocument: MasterLayoutDocument = {
      ...blankDoc,
      meta: {
        managedLayout: {
          catalogId: "bni-video",
          category: "video",
          variant: "branded-large",
          chromeMode: "reserved",
          contentBounds: { x: 0, y: 0, w: 13.333, h: 7.5 },
        },
      },
    };
    const theme = {
      ...logoOnlyTheme(),
      logoAssetId: null,
      headerEnabled: true,
      headerAssetId: "header-asset",
      headerHeightIn: 0.8,
    };
    const result = resolveChapterSlideLayouts(
      makeContext({
        chapterId: kronosId,
        isReferenceChapter: true,
        activeLayoutSnapshot: null,
        slideDefs: [{ slideKey: "slide_a", templateKey: "video", label: "Video", masterLayoutId: "managed-layout" }],
        masterLayouts: [{ id: "managed-layout", name: "Managed video", document: managedDocument }],
      }),
      [{ id: "header-asset", chapterId: kronosId, filename: "header.png" }],
      { chapterTheme: theme },
    );

    expect(result.resolvedLayouts.slide_a?.elements.some((element) => element.id === "chapter-theme-header")).toBe(true);
    expect(result.assetLookup["header-asset"]).toBeTruthy();
  });

  it("keeps a reference chapter without a selected layout on its baked base", () => {
    const kronosId = "kronos-1";
    const result = resolveChapterSlideLayouts(
      makeContext({
        chapterId: kronosId,
        isReferenceChapter: true,
        activeLayoutSnapshot: null,
        masterLayouts: [{ id: "implicit-default", name: "Default — welcome", document: blankDoc }],
      }),
      [{ id: "logo-asset-1", chapterId: kronosId, filename: "logo.png" }],
      {
        chapterTheme: logoOnlyTheme(),
        assetDimensions: { "logo-asset-1": { width: 200, height: 100 } },
      },
    );
    expect(result.resolvedLayouts.slide_a).toBeNull();
    expect(result.linkedLayoutKeys).toEqual([]);

    const body = { slides: { x: 1 } };
    const injected = injectChapterLayouts({
      body,
      chapterId: kronosId,
      isReferenceChapter: true,
      resolution: result,
    });
    expect(injected).toBe(body);
    expect(injected).not.toHaveProperty("resolved_layouts");
  });
});

describe("injectChapterLayouts", () => {
  const resolution = {
    resolvedLayouts: { slide_a: blankDoc },
    assetLookup: {},
    linkedLayoutKeys: ["slide_a"],
  };

  it("injects chapter identity + layouts for a non-reference chapter", () => {
    const out = injectChapterLayouts({
      body: { slides: {} },
      chapterId: "chapter-1",
      isReferenceChapter: false,
      resolution,
    });
    expect(out).not.toBe({ slides: {} });
    expect(out.chapter_id).toBe("chapter-1");
    expect(out).not.toHaveProperty("kronos_chapter_id");
    expect(out.resolved_layouts).toEqual({ slide_a: blankDoc });
    expect(out.linked_layout_keys).toEqual(["slide_a"]);
  });

  it("leaves the payload untouched for an unselected reference chapter", () => {
    const body = { slides: { x: 1 }, enabled: {} };
    const out = injectChapterLayouts({
      body,
      chapterId: "kronos-1",
      isReferenceChapter: true,
      resolution: { resolvedLayouts: { slide_a: null }, assetLookup: {}, linkedLayoutKeys: [] },
    });
    expect(out).toBe(body);
    expect(out).not.toHaveProperty("chapter_id");
    expect(out).not.toHaveProperty("resolved_layouts");
  });

  it("injects an explicitly selected layout for a reference chapter", () => {
    const out = injectChapterLayouts({
      body: { slides: {} },
      chapterId: "kronos-1",
      isReferenceChapter: true,
      resolution,
    });

    expect(out).toMatchObject({
      chapter_id: "kronos-1",
      resolved_layouts: { slide_a: blankDoc },
      linked_layout_keys: ["slide_a"],
    });
  });

  it("injects for a non-reference chapter", () => {
    const out = injectChapterLayouts({
      body: {},
      chapterId: "chapter-1",
      isReferenceChapter: false,
      resolution,
    });
    expect(out.chapter_id).toBe("chapter-1");
    expect(out).not.toHaveProperty("kronos_chapter_id");
  });

  it("leaves every chapter payload untouched when no selected layout resolves", () => {
    const body = {};
    const out = injectChapterLayouts({
      body,
      chapterId: "chapter-1",
      isReferenceChapter: false,
      resolution: { resolvedLayouts: {}, assetLookup: {}, linkedLayoutKeys: [] },
    });
    expect(out).toBe(body);
    expect(out).not.toHaveProperty("chapter_id");
    expect(out).not.toHaveProperty("resolved_layouts");
    expect(out).not.toHaveProperty("asset_lookup");
  });

  it("does not mutate the input body", () => {
    const body = { slides: {} };
    injectChapterLayouts({
      body,
      chapterId: "chapter-1",
      isReferenceChapter: false,
      resolution,
    });
    expect(body).toEqual({ slides: {} });
  });
});

describe("expandLinkedLayoutKeys", () => {
  it("propagates an explicit base link to concrete renderer overflow origins only", () => {
    expect(expandLinkedLayoutKeys(
      ["slide_designation"],
      ["slide_designation", "slide_designation__1", "slide_other__1"],
    )).toEqual(["slide_designation", "slide_designation__1"]);
  });
});
