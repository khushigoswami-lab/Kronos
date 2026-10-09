import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { mergeChapterThemeIntoDocument, type ChapterThemeBrandFields } from "../chapter-theme-elements";
import { resolveChapterSlideLayouts, type ChapterLayoutInjectionContext } from "../chapter-layout-injection";
import { resolveSlideBackground } from "../resolve-slide-background";
import { baseLayoutSettings } from "../chapter-theme-settings";
import {
  buildAppliedLayoutSnapshot,
  planManagedLayoutPublication,
} from "../managed-layout-publication";
import { createManagedLayoutDocument } from "../managed-layout-catalog";
import { defaultLayoutDocument } from "../layout-defaults";
import type { MasterLayoutDocument } from "../master-layout";

const LT19_BG = "lt19-bg-asset";
const LT20_BG = "lt20-bg-asset";

function theme(overrides: Partial<ChapterThemeBrandFields> = {}, settings?: Record<string, unknown> | null): ChapterThemeBrandFields {
  return {
    logoAssetId: null, logoXIn: null, logoYIn: null, logoWidthIn: null, logoOpacity: null,
    logo2AssetId: null, logo2XIn: null, logo2YIn: null, logo2WidthIn: null, logo2Opacity: null,
    logos: null,
    headerAssetId: null, headerHeightIn: null, headerEnabled: false, headerOpacity: null,
    footerAssetId: null, footerHeightIn: null, footerEnabled: false, footerOpacity: null,
    bgAssetId: null, bgFit: null, bgEnabled: false,
    colorPrimary: null, colorSecondary: null,
    headerText: null, headerTextColor: null, headerTextSize: null, headerTextBold: false, headerTextItalic: false,
    headerTextXIn: null, headerTextYIn: null,
    footerText: null, footerTextColor: null, footerTextSize: null, footerTextBold: false, footerTextItalic: false,
    footerTextXIn: null, footerTextYIn: null,
    timerEnabled: false, timerSeconds: null, timerXIn: null, timerYIn: null, timerSizeIn: null,
    timerBgColor: null, timerTextColor: null, timerBorderRadius: null, timerShape: null, timerFontFamily: null,
    ...(settings === undefined ? {} : { settings }),
    ...overrides,
  };
}

/** A theme that would draw every kind of chrome in LEGACY mode. */
const fullChrome: Partial<ChapterThemeBrandFields> = {
  headerEnabled: true, headerAssetId: "hdr", headerText: "Header text",
  footerEnabled: true, footerAssetId: "ftr", footerText: "Footer text",
  logos: [{ assetId: "logo-1", xIn: 1, yIn: 1, widthIn: 1, opacity: null }],
  bgEnabled: true, bgAssetId: LT20_BG, bgFit: "fill",
};

const base = (settings: Record<string, unknown>) => ({ chromeMode: "BASE_LAYOUT", ...settings });

function doc(overrides: Partial<MasterLayoutDocument> = {}): MasterLayoutDocument {
  return {
    version: 1,
    size: { w: 13.333, h: 7.5, unit: "in" },
    background: { type: "theme" },
    elements: [],
    slots: [],
    ...overrides,
  };
}

const image = (id: string, assetId: string) => ({ id, type: "image" as const, bbox: { x: 0, y: 0, w: 1, h: 1 }, assetId });
const rect = (id: string) => ({ id, type: "rect" as const, bbox: { x: 0, y: 0, w: 1, h: 1 }, fill: { type: "solid" as const, color: "#112233" } });

const elementIds = (document: MasterLayoutDocument | null) => (document?.elements ?? []).map((e) => e.id);

describe("baseLayoutSettings", () => {
  it("is null unless the settings select BASE_LAYOUT", () => {
    expect(baseLayoutSettings(undefined)).toBeNull();
    expect(baseLayoutSettings(null)).toBeNull();
    expect(baseLayoutSettings({ chromeMode: "LEGACY" })).toBeNull();
    expect(baseLayoutSettings("junk")).toBeNull();
    expect(baseLayoutSettings({ chromeMode: "BASE_LAYOUT", fontFamily: "Arial" })).toMatchObject({
      chromeMode: "BASE_LAYOUT",
      fontFamily: "Arial",
      layoutOverrides: {},
      replaceBackgroundAssetIds: [],
    });
  });
});

describe("resolveSlideBackground in BASE_LAYOUT", () => {
  const t = { bgEnabled: true, bgAssetId: LT20_BG, bgFit: "fill" };

  it("keeps the theme-type background as 'theme' instead of the theme image, and leaves explicit backgrounds alone", () => {
    expect(resolveSlideBackground({ type: "theme" }, t, { baseLayout: true })).toEqual({ type: "theme" });
    expect(resolveSlideBackground({ type: "image", fit: "cover" }, t, { baseLayout: true })).toEqual({ type: "theme" });
    expect(resolveSlideBackground({ type: "color", value: "#FFFFFF" }, t, { baseLayout: true })).toEqual({ type: "color", value: "#FFFFFF" });
    expect(resolveSlideBackground({ type: "image", assetId: "own", fit: "cover" }, t, { baseLayout: true })).toEqual({ type: "image", assetId: "own", fit: "cover" });
  });

  it("LEGACY behaviour (no option) is unchanged", () => {
    expect(resolveSlideBackground({ type: "theme" }, t)).toEqual({ type: "image", assetId: LT20_BG, fit: "fill" });
    expect(resolveSlideBackground({ type: "theme" }, null)).toEqual({ type: "image", assetId: "_seed/kronos-bg", fit: "cover" });
  });
});

describe("mergeChapterThemeIntoDocument in BASE_LAYOUT", () => {
  it("emits no header, footer, logo, background, header-text or footer-text elements", () => {
    const merged = mergeChapterThemeIntoDocument(doc(), theme(fullChrome, base({})), {});

    expect(elementIds(merged)).toEqual([]);
    expect(merged?.background).toEqual({ type: "theme" });
  });

  it("LEGACY with the very same fields still draws all of them (control)", () => {
    const merged = mergeChapterThemeIntoDocument(doc(), theme(fullChrome, { chromeMode: "LEGACY" }), {});

    expect(elementIds(merged)).toEqual(expect.arrayContaining([
      "chapter-theme-header", "chapter-theme-footer", "chapter-theme-header-text", "chapter-theme-footer-text", "chapter-theme-logo-0",
    ]));
    expect(merged?.background).toEqual({ type: "image", assetId: LT20_BG, fit: "fill" });
  });

  it("LEGACY output is byte-identical whether the theme has no settings, null settings or explicit LEGACY settings", () => {
    const source = doc({ elements: [rect("own")] });
    const none = mergeChapterThemeIntoDocument(source, theme(fullChrome), {}, { showTimer: true });
    const nullSettings = mergeChapterThemeIntoDocument(source, theme(fullChrome, null), {}, { showTimer: true });
    const legacy = mergeChapterThemeIntoDocument(source, theme(fullChrome, { chromeMode: "LEGACY", layoutOverrides: { a: "b" }, replaceBackgroundAssetIds: ["own"] }), {}, { showTimer: true });

    expect(JSON.stringify(nullSettings)).toBe(JSON.stringify(none));
    expect(JSON.stringify(legacy)).toBe(JSON.stringify(none));
  });

  it("leaves the timer handling unchanged", () => {
    const timer = { timerEnabled: true, timerSeconds: 60, timerBgColor: "#3B48AE", timerTextColor: "#FFFFFF", timerShape: "circle" };
    const baseMerged = mergeChapterThemeIntoDocument(doc(), theme(timer, base({})), {});
    const legacyMerged = mergeChapterThemeIntoDocument(doc(), theme(timer, { chromeMode: "LEGACY" }), {});

    expect(elementIds(baseMerged)).toEqual(["chapter-theme-timer-bg", "chapter-theme-timer-text"]);
    expect(baseMerged?.elements).toEqual(legacyMerged?.elements);
  });

  it("keeps a layout's own elements and explicit colour background", () => {
    const merged = mergeChapterThemeIntoDocument(
      doc({ background: { type: "color", value: "#000000" }, elements: [rect("own")] }),
      theme(fullChrome, base({})),
      {},
    );
    expect(elementIds(merged)).toEqual(["own"]);
    expect(merged?.background).toEqual({ type: "color", value: "#000000" });
  });

  it("does not fabricate a layout for a slide that has none", () => {
    expect(mergeChapterThemeIntoDocument(null, theme(fullChrome, base({})), {})).toBeNull();
  });

  it("replaces a layout background image listed in replaceBackgroundAssetIds with the theme background", () => {
    const merged = mergeChapterThemeIntoDocument(
      doc({ background: { type: "image", assetId: LT19_BG, fit: "cover" } }),
      theme(fullChrome, base({ replaceBackgroundAssetIds: [LT19_BG] })),
      {},
    );
    expect(merged?.background).toEqual({ type: "theme" });
  });

  it("keeps a layout background image that is not in the list", () => {
    const merged = mergeChapterThemeIntoDocument(
      doc({ background: { type: "image", assetId: "somebody-elses", fit: "cover" } }),
      theme(fullChrome, base({ replaceBackgroundAssetIds: [LT19_BG] })),
      {},
    );
    expect(merged?.background).toEqual({ type: "image", assetId: "somebody-elses", fit: "cover" });
  });

  it("drops image elements of the replaced ids and of the seed LT19 chrome, keeping every other element", () => {
    const merged = mergeChapterThemeIntoDocument(
      doc({
        elements: [
          image("a", LT19_BG),
          image("b", "_seed/kronos-bg"),
          image("c", "_seed/kronos-header"),
          image("d", "_seed/kronos-footer"),
          image("keep-image", "photo-asset"),
          rect("keep-rect"),
        ],
      }),
      theme({}, base({ replaceBackgroundAssetIds: [LT19_BG] })),
      {},
    );
    expect(elementIds(merged)).toEqual(["keep-image", "keep-rect"]);
  });

  it("drops the seed chrome images even when replaceBackgroundAssetIds is empty", () => {
    const merged = mergeChapterThemeIntoDocument(
      doc({ elements: [image("b", "_seed/kronos-bg"), rect("keep")] }),
      theme({}, base({})),
      {},
    );
    expect(elementIds(merged)).toEqual(["keep"]);
  });

  it("LEGACY never drops anything, whatever the lists say", () => {
    const source = doc({ background: { type: "image", assetId: LT19_BG, fit: "cover" }, elements: [image("b", "_seed/kronos-bg"), image("a", LT19_BG)] });
    const merged = mergeChapterThemeIntoDocument(source, theme({}, { chromeMode: "LEGACY", replaceBackgroundAssetIds: [LT19_BG] }), {});
    expect(merged).toEqual(source);
  });
});

describe("layout resolution in BASE_LAYOUT", () => {
  const FROM = "11111111-1111-4111-8111-111111111111";
  const TO = "22222222-2222-4222-8222-222222222222";
  const THIRD = "33333333-3333-4333-8333-333333333333";
  const OTHER = "44444444-4444-4444-8444-444444444444";

  const fromSnapshot = doc({ elements: [rect("from-snapshot")] });
  const fromCurrent = doc({ elements: [rect("from-current")] });
  const toCurrent = doc({ elements: [rect("to-current")] });
  const thirdCurrent = doc({ elements: [rect("third-current")] });
  const otherCurrent = doc({ elements: [rect("other-current")] });

  function ctx(overrides: Partial<ChapterLayoutInjectionContext> = {}): ChapterLayoutInjectionContext {
    return {
      chapterId: "chapter-1",
      isReferenceChapter: false,
      pptLayoutOption: "CUSTOM",
      activeLayoutSnapshot: null,
      slideDefs: [
        { slideKey: "weekly", templateKey: "title_only", label: "Weekly", masterLayoutId: FROM, appliedLayoutSnapshot: fromSnapshot },
        { slideKey: "other", templateKey: "title_only", label: "Other", masterLayoutId: OTHER, appliedLayoutSnapshot: otherCurrent },
        { slideKey: "plain", templateKey: "title_only", label: "Plain", masterLayoutId: null },
      ],
      masterLayouts: [
        { id: FROM, name: "LT19 weekly", document: fromCurrent },
        { id: TO, name: "LT20 weekly", document: toCurrent },
        { id: THIRD, name: "Third", document: thirdCurrent },
        { id: OTHER, name: "Other", document: otherCurrent },
      ],
      ...overrides,
    };
  }

  const resolve = (context: ChapterLayoutInjectionContext, t: ChapterThemeBrandFields | null) =>
    resolveChapterSlideLayouts(context, [], { chapterTheme: t, assetDimensions: {} });

  let warn: ReturnType<typeof vi.spyOn>;
  beforeEach(() => {
    warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
  });
  afterEach(() => warn.mockRestore());

  it("renders a slide whose master is overridden from the target master's CURRENT document", () => {
    const result = resolve(ctx(), theme({}, base({ layoutOverrides: { [FROM]: TO } })));

    expect(elementIds(result.resolvedLayouts.weekly)).toEqual(["to-current"]);
    expect(result.linkedLayoutKeys).toEqual(expect.arrayContaining(["weekly", "other"]));
    // A slide on another master and a slide with no layout are untouched.
    expect(elementIds(result.resolvedLayouts.other)).toEqual(["other-current"]);
    expect(result.resolvedLayouts.plain).toBeNull();
  });

  it("is one hop: A -> B and B -> C renders A from B, not from C", () => {
    const result = resolve(ctx(), theme({}, base({ layoutOverrides: { [FROM]: TO, [TO]: THIRD } })));
    expect(elementIds(result.resolvedLayouts.weekly)).toEqual(["to-current"]);
  });

  it("builds the replacement exactly like Apply builds a snapshot, including a managed master", () => {
    const managed = createManagedLayoutDocument("bni-title-only-standard");
    const context = ctx({ masterLayouts: [{ id: FROM, name: "from", document: fromCurrent }, { id: TO, name: "managed", document: managed }] });

    const result = resolve(context, theme({}, base({ layoutOverrides: { [FROM]: TO } })));

    const expected = buildAppliedLayoutSnapshot(managed);
    expect(result.resolvedLayouts.weekly?.templateKey).toBe("title_only");
    expect(result.resolvedLayouts.weekly?.meta?.managedLayout?.catalogId).toBe("bni-title-only-standard");
    expect(result.resolvedLayouts.weekly?.meta?.managedLayout).toEqual(expected.meta?.managedLayout);
    expect(result.resolvedLayouts.weekly?.slots.map((s) => s.name)).toEqual(expected.slots.map((s) => s.name));
    expect(result.linkedLayoutKeys).toContain("weekly");
  });

  it("rejects a managed video replacement for a title-only slide without changing its neighbors", () => {
    const managed = createManagedLayoutDocument("bni-video-centred");
    const context = ctx({
      masterLayouts: [
        { id: FROM, name: "from", document: fromCurrent },
        { id: TO, name: "managed video", document: managed },
      ],
    });

    const result = resolve(context, theme({}, base({ layoutOverrides: { [FROM]: TO } })));

    expect(result.resolvedLayouts.weekly).toBeNull();
    expect(result.linkedLayoutKeys).not.toContain("weekly");
    expect(elementIds(result.resolvedLayouts.other)).toEqual(["other-current"]);
    expect(result.linkedLayoutKeys).toContain("other");
    expect(result.resolvedLayouts.plain).toBeNull();
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("title_only cannot render video layout"));
  });

  it("ignores an override whose target is missing, archived or another chapter's, and warns", () => {
    const missing = resolve(ctx(), theme({}, base({ layoutOverrides: { [FROM]: "99999999-9999-4999-8999-999999999999" } })));

    expect(elementIds(missing.resolvedLayouts.weekly)).toEqual(["from-snapshot"]);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("layout override"));
  });

  it("ignores an override whose target document is an invalid managed layout, and warns", () => {
    const broken = { ...doc(), meta: { managedLayout: { id: "x" } } } as unknown as MasterLayoutDocument;
    const result = resolve(
      ctx({ masterLayouts: [{ id: FROM, name: "from", document: fromCurrent }, { id: TO, name: "broken", document: broken }] }),
      theme({}, base({ layoutOverrides: { [FROM]: TO } })),
    );
    expect(elementIds(result.resolvedLayouts.weekly)).toEqual(["from-snapshot"]);
    expect(warn).toHaveBeenCalled();
  });

  it("LEGACY ignores layoutOverrides completely and matches the output without any settings", () => {
    const withSettings = resolve(ctx(), theme({}, { chromeMode: "LEGACY", layoutOverrides: { [FROM]: TO } }));
    const without = resolve(ctx(), theme({}));
    const nullTheme = resolve(ctx(), null);

    expect(withSettings).toEqual(without);
    expect(elementIds(withSettings.resolvedLayouts.weekly)).toEqual(["from-snapshot"]);
    expect(nullTheme.resolvedLayouts.weekly).toEqual({ ...fromSnapshot, templateKey: "title_only" });
  });

  it("LEGACY fixture: resolved_layouts, asset_lookup and linked_layout_keys do not depend on the new settings at all", () => {
    const chrome = { ...fullChrome };
    const rows = [{ id: "hdr", chapterId: "chapter-1", filename: "h.png" }, { id: "ftr", chapterId: "chapter-1", filename: "f.png" }, { id: "logo-1", chapterId: "chapter-1", filename: "l.png" }, { id: LT20_BG, chapterId: "chapter-1", filename: "b.png" }];
    const run = (t: ChapterThemeBrandFields) =>
      resolveChapterSlideLayouts(ctx({ activeLayoutSnapshot: doc() }), rows, { chapterTheme: t, assetDimensions: {} });

    const legacyNone = run(theme(chrome));
    expect(run(theme(chrome, null))).toEqual(legacyNone);
    expect(run(theme(chrome, { chromeMode: "LEGACY", fontFamily: "Arial", replaceBackgroundAssetIds: [LT20_BG], layoutOverrides: { [FROM]: TO } }))).toEqual(legacyNone);
    expect(Object.keys(legacyNone.assetLookup)).toEqual(expect.arrayContaining(["hdr", "ftr", "logo-1", LT20_BG]));
  });

  it("the reference-chapter merge skip stays for LEGACY but does not apply in BASE_LAYOUT", () => {
    const referenceDoc = doc({ background: { type: "image", assetId: LT19_BG, fit: "cover" }, elements: [image("b", "_seed/kronos-bg"), rect("keep")] });
    const context = ctx({
      isReferenceChapter: true,
      activeLayoutSnapshot: referenceDoc,
      slideDefs: [{ slideKey: "plain", templateKey: "title_only", label: "Plain", masterLayoutId: null }],
    });

    const legacy = resolve(context, theme(fullChrome, { chromeMode: "LEGACY", replaceBackgroundAssetIds: [LT19_BG] }));
    expect(legacy.resolvedLayouts.plain).toEqual({ ...referenceDoc, templateKey: "title_only" });

    const baseLayout = resolve(context, theme(fullChrome, base({ replaceBackgroundAssetIds: [LT19_BG] })));
    expect(baseLayout.resolvedLayouts.plain?.background).toEqual({ type: "theme" });
    expect(elementIds(baseLayout.resolvedLayouts.plain)).toEqual(["keep"]);
  });

  it("overrides also apply for the reference chapter in BASE_LAYOUT", () => {
    const result = resolve(ctx({ isReferenceChapter: true }), theme({}, base({ layoutOverrides: { [FROM]: TO } })));
    expect(elementIds(result.resolvedLayouts.weekly)).toEqual(["to-current"]);
  });

  it("applies the background replacement and element dropping to every resolved layout, including chapter-source ones", () => {
    const chapterDoc = doc({ background: { type: "image", assetId: LT19_BG, fit: "cover" }, elements: [image("old-header", "_seed/kronos-header"), rect("keep")] });
    const result = resolve(
      ctx({ activeLayoutSnapshot: chapterDoc, slideDefs: [{ slideKey: "plain", templateKey: "title_only", label: "Plain", masterLayoutId: null }] }),
      theme({}, base({ replaceBackgroundAssetIds: [LT19_BG] })),
    );
    expect(result.resolvedLayouts.plain?.background).toEqual({ type: "theme" });
    expect(elementIds(result.resolvedLayouts.plain)).toEqual(["keep"]);
  });

  it("does not ask for the dropped LT19 assets when building asset_lookup", () => {
    const chapterDoc = doc({ background: { type: "image", assetId: LT19_BG, fit: "cover" }, elements: [image("x", "legacy-header")] });
    const rows = [{ id: LT19_BG, chapterId: "chapter-1", filename: "bg19.png" }, { id: "legacy-header", chapterId: "chapter-1", filename: "h19.png" }];
    const result = resolveChapterSlideLayouts(
      ctx({ activeLayoutSnapshot: chapterDoc, slideDefs: [{ slideKey: "plain", templateKey: "title_only", label: "Plain", masterLayoutId: null }] }),
      rows,
      { chapterTheme: theme({}, base({ replaceBackgroundAssetIds: [LT19_BG, "legacy-header"] })), assetDimensions: {} },
    );
    expect(Object.keys(result.assetLookup)).not.toContain(LT19_BG);
    expect(Object.keys(result.assetLookup)).not.toContain("legacy-header");
  });
});

describe("buildAppliedLayoutSnapshot", () => {
  it("returns a legacy document untouched, as Apply stores it", () => {
    const legacy = defaultLayoutDocument();
    expect(buildAppliedLayoutSnapshot(legacy)).toBe(legacy);
  });

  it("returns exactly the snapshot planManagedLayoutPublication stores for a managed document", () => {
    const managed = createManagedLayoutDocument("bni-video-centred");
    const plan = planManagedLayoutPublication({
      document: managed,
      scope: "ALL",
      slides: [{ slideKey: "video", slideType: "STATIC", templateKey: managed.templateKey ?? null }],
      roleMappings: [],
    });
    expect(plan).not.toBeNull();
    expect(buildAppliedLayoutSnapshot(managed)).toEqual(plan!.snapshot);
  });
});
