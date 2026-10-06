import { beforeEach, describe, expect, it } from "vitest";

import {
  attachChapterThemeToPayload,
  buildChapterThemePayload,
  chapterThemeAssetIds,
  ChapterThemePresetNotFoundError,
  resolveEffectiveChapterTheme,
  type EffectiveChapterTheme,
} from "../chapter-theme-payload";
import { createPptJobFingerprint } from "../jobs/fingerprint";
import { createFakeThemeDb } from "./fake-theme-db";

const CHAPTER = "chapter-a";
const OTHER = "chapter-b";

const fullPageNumber = {
  enabled: true,
  xIn: 12.062,
  yIn: 6.896,
  widthIn: 0.573,
  heightIn: 0.292,
  fontSizePt: 20,
  color: "#FFFFFF",
  bold: false,
  align: "right" as const,
  minDigits: 2 as const,
  iconAssetId: "icon-1",
  iconXIn: 12.688,
  iconYIn: 6.66,
  iconWidthIn: 0.253,
  iconHeightIn: 0.333,
};

function rowTheme(overrides: Record<string, unknown> = {}, settings: Record<string, unknown> = {}) {
  return {
    id: "row-1",
    chapterId: CHAPTER,
    logoAssetId: null, logoXIn: null, logoYIn: null, logoWidthIn: null, logoOpacity: null,
    logo2AssetId: null, logo2XIn: null, logo2YIn: null, logo2WidthIn: null, logo2Opacity: null,
    logos: null,
    headerAssetId: null, headerHeightIn: null, headerEnabled: true, headerOpacity: null,
    footerAssetId: null, footerHeightIn: null, footerEnabled: true, footerOpacity: null,
    bgAssetId: null, bgFit: null, bgEnabled: false,
    colorPrimary: null, colorSecondary: null, colorAccent: null, colorText: null, colorBackground: null,
    timerEnabled: false, timerSeconds: null, timerXIn: null, timerYIn: null, timerSizeIn: null,
    timerBgColor: null, timerTextColor: null, timerBorderRadius: null, timerShape: null, timerFontFamily: null,
    settings: { chromeMode: "LEGACY", ...settings },
    ...overrides,
  };
}

const effective = (theme: ReturnType<typeof rowTheme> | null, extra: Partial<EffectiveChapterTheme> = {}) =>
  ({
    source: theme ? "row" : "none",
    presetId: null,
    name: theme ? "Chapter theme" : "No theme",
    theme: theme ? { ...theme, settings: { fontFamily: null, pageNumber: null, replaceBackgroundAssetIds: [], layoutOverrides: {}, ...theme.settings } } : null,
    ...extra,
  }) as unknown as EffectiveChapterTheme;

describe("buildChapterThemePayload", () => {
  it("LEGACY carries only id, name and chromeMode, whatever the row holds", () => {
    const payload = buildChapterThemePayload(
      effective(rowTheme({ headerAssetId: "h", bgAssetId: "b", bgEnabled: true, colorPrimary: "#3B48AE", timerShape: "circle" })),
    );
    expect(payload).toEqual({ id: "chapter-theme", name: "Chapter theme", chromeMode: "LEGACY" });
    expect(Object.keys(payload).sort()).toEqual(["chromeMode", "id", "name"]);
  });

  it("no theme at all is the LEGACY minimal payload with id 'none'", () => {
    expect(buildChapterThemePayload(effective(null))).toEqual({ id: "none", name: "No theme", chromeMode: "LEGACY" });
  });

  it("uses the preset id when the effective theme comes from a preset", () => {
    const payload = buildChapterThemePayload(effective(rowTheme(), { source: "preset", presetId: "preset-9", name: "LT19" }));
    expect(payload).toEqual({ id: "preset-9", name: "LT19", chromeMode: "LEGACY" });
  });

  it("BASE_LAYOUT maps every theme field and applies the documented defaults", () => {
    const payload = buildChapterThemePayload(
      effective(
        rowTheme(
          {
            bgEnabled: true, bgAssetId: "bg-1", bgFit: "fill",
            headerAssetId: "header-1", footerAssetId: "footer-1",
            logos: [{ assetId: "logo-1", xIn: 1, yIn: 2, widthIn: 3, opacity: null }, { assetId: "logo-2", xIn: 4, yIn: 5, widthIn: 1, opacity: 0.5 }],
            colorPrimary: "#3B48AE", colorText: "#25282B", colorSecondary: "#5D6268", colorAccent: "#E7621B", colorBackground: "#FFFFFF",
            timerBgColor: "#3B48AE", timerTextColor: "#FFFFFF", timerShape: "snip-top-left", timerFontFamily: "Arial",
          },
          { chromeMode: "BASE_LAYOUT", fontFamily: "Arial", pageNumber: fullPageNumber },
        ),
      ),
    );

    expect(payload).toEqual({
      id: "chapter-theme",
      name: "Chapter theme",
      chromeMode: "BASE_LAYOUT",
      background: { assetId: "bg-1", fit: "stretch" },
      header: { assetId: "header-1", heightIn: 0.6, opacity: 1 },
      footer: { assetId: "footer-1", heightIn: 0.4, opacity: 1 },
      logos: [
        { assetId: "logo-1", xIn: 1, yIn: 2, widthIn: 3, opacity: 1 },
        { assetId: "logo-2", xIn: 4, yIn: 5, widthIn: 1, opacity: 0.5 },
      ],
      palette: { primary: "#3B48AE", text: "#25282B", muted: "#5D6268", accent: "#E7621B", background: "#FFFFFF" },
      fontFamily: "Arial",
      pageNumber: {
        xIn: 12.062, yIn: 6.896, widthIn: 0.573, heightIn: 0.292, fontSizePt: 20, color: "#FFFFFF", bold: false,
        align: "right", minDigits: 2,
        icon: { assetId: "icon-1", xIn: 12.688, yIn: 6.66, widthIn: 0.253, heightIn: 0.333 },
      },
      timer: { bgColor: "#3B48AE", textColor: "#FFFFFF", shape: "snip-top-left", fontFamily: "Arial" },
      photoShape: null,
      keepOutZones: [],
    });
    expect(chapterThemeAssetIds(payload).sort()).toEqual(["bg-1", "footer-1", "header-1", "icon-1", "logo-1", "logo-2"]);
  });

  it("BASE_LAYOUT carries photoShape and keepOutZones, copied from the settings", () => {
    const zones = [
      { xIn: 0.1, yIn: 0.1, widthIn: 4, heightIn: 1.2 },
      { xIn: 9, yIn: 0.1, widthIn: 4, heightIn: 1 },
    ];
    const payload = buildChapterThemePayload(
      effective(rowTheme({}, { chromeMode: "BASE_LAYOUT", photoShape: "rect", keepOutZones: zones })),
    );
    expect(payload.photoShape).toBe("rect");
    expect(payload.keepOutZones).toEqual(zones);
    // a copy, so a later mutation of the payload cannot leak into the stored settings
    expect(payload.keepOutZones).not.toBe(zones);
  });

  it("BASE_LAYOUT without the new settings sends photoShape null and no zones", () => {
    const payload = buildChapterThemePayload(effective(rowTheme({}, { chromeMode: "BASE_LAYOUT" })));
    expect(payload.photoShape).toBeNull();
    expect(payload.keepOutZones).toEqual([]);
  });

  it("LEGACY never carries photoShape or keepOutZones, even when the settings hold them", () => {
    const zones = [{ xIn: 0.1, yIn: 0.1, widthIn: 4, heightIn: 1.2 }];
    const payload = buildChapterThemePayload(
      effective(rowTheme({}, { chromeMode: "LEGACY", photoShape: "rect", keepOutZones: zones })),
    );
    expect(payload).toStrictEqual({ id: "chapter-theme", name: "Chapter theme", chromeMode: "LEGACY" });
    expect(Object.keys(payload).sort()).toEqual(["chromeMode", "id", "name"]);
    expect("photoShape" in payload).toBe(false);
    expect("keepOutZones" in payload).toBe(false);
  });

  it("BASE_LAYOUT honours explicit heights, opacities and cover fit, and migrates the legacy logo scalars", () => {
    const payload = buildChapterThemePayload(
      effective(
        rowTheme(
          {
            bgEnabled: true, bgAssetId: "bg-1", bgFit: "cover",
            headerAssetId: "header-1", headerHeightIn: 1.2, headerOpacity: 0.4,
            footerAssetId: "footer-1", footerHeightIn: 0.9, footerOpacity: 0.7,
            logoAssetId: "logo-1", logoXIn: 1, logoYIn: 2, logoWidthIn: 3, logoOpacity: 0.2,
          },
          { chromeMode: "BASE_LAYOUT" },
        ),
      ),
    );
    expect(payload.background).toEqual({ assetId: "bg-1", fit: "cover" });
    expect(payload.header).toEqual({ assetId: "header-1", heightIn: 1.2, opacity: 0.4 });
    expect(payload.footer).toEqual({ assetId: "footer-1", heightIn: 0.9, opacity: 0.7 });
    expect(payload.logos).toEqual([{ assetId: "logo-1", xIn: 1, yIn: 2, widthIn: 3, opacity: 0.2 }]);
  });

  it("BASE_LAYOUT ignores a disabled header, footer or background and a disabled page number", () => {
    const payload = buildChapterThemePayload(
      effective(
        rowTheme(
          { headerEnabled: false, headerAssetId: "h", footerEnabled: false, footerAssetId: "f", bgEnabled: false, bgAssetId: "b" },
          { chromeMode: "BASE_LAYOUT", pageNumber: { ...fullPageNumber, enabled: false } },
        ),
      ),
    );
    expect(payload.header).toBeNull();
    expect(payload.footer).toBeNull();
    expect(payload.background).toBeNull();
    expect(payload.pageNumber).toBeNull();
    expect(payload.timer).toBeNull();
    expect(payload.logos).toEqual([]);
    expect(chapterThemeAssetIds(payload)).toEqual([]);
  });

  it("BASE_LAYOUT page number without an icon has icon null, and an unknown timer shape is dropped", () => {
    const payload = buildChapterThemePayload(
      effective(
        rowTheme({ timerShape: "hexagon", timerBgColor: "#111111" }, {
          chromeMode: "BASE_LAYOUT",
          pageNumber: { ...fullPageNumber, iconAssetId: null, iconXIn: null, iconYIn: null, iconWidthIn: null, iconHeightIn: null },
        }),
      ),
    );
    expect(payload.pageNumber?.icon).toBeNull();
    expect(payload.timer).toEqual({ bgColor: "#111111", textColor: null, shape: null, fontFamily: null });
  });

  it("is a plain JSON value (no undefined) so the job fingerprint can canonicalise it", () => {
    const payload = buildChapterThemePayload(effective(rowTheme({}, { chromeMode: "BASE_LAYOUT" })));
    expect(() => createPptJobFingerprint({ chapterId: CHAPTER, payload: { chapter_theme: payload }, attachments: [], rendererVersion: "test-build" })).not.toThrow();
  });
});

describe("attachChapterThemeToPayload", () => {
  const assets = [
    { id: "bg-1", chapterId: CHAPTER, filename: "bg.jpeg" },
    { id: "icon-1", chapterId: CHAPTER, filename: "icon.png" },
    { id: "unrelated", chapterId: CHAPTER, filename: "x.png" },
  ];

  it("LEGACY adds only chapter_theme: every other key, including asset_lookup, is untouched", () => {
    const body = { slides: { a: 1 }, resolved_layouts: { a: null }, asset_lookup: { z: "/z.png" }, linked_layout_keys: ["a"] };
    const payload = buildChapterThemePayload(effective(rowTheme({ bgEnabled: true, bgAssetId: "bg-1" })));

    const out = attachChapterThemeToPayload(body, payload, assets);

    expect(out).toEqual({ ...body, chapter_theme: { id: "chapter-theme", name: "Chapter theme", chromeMode: "LEGACY" } });
    expect(out.asset_lookup).toBe(body.asset_lookup);
    expect(body).not.toHaveProperty("chapter_theme");
  });

  it("is present even when the body has no layouts at all", () => {
    const out = attachChapterThemeToPayload({ slides: {} }, buildChapterThemePayload(effective(null)), []);
    expect(out.chapter_theme).toEqual({ id: "none", name: "No theme", chromeMode: "LEGACY" });
    expect(out).not.toHaveProperty("asset_lookup");
  });

  it("BASE_LAYOUT resolves the theme's assets (and the seed assets) through asset_lookup, keeping existing entries", () => {
    const payload = buildChapterThemePayload(
      effective(
        rowTheme({ bgEnabled: true, bgAssetId: "bg-1" }, { chromeMode: "BASE_LAYOUT", pageNumber: fullPageNumber }),
      ),
    );

    const out = attachChapterThemeToPayload({ asset_lookup: { z: "/z.png" } }, payload, assets);

    const lookup = out.asset_lookup as Record<string, string>;
    expect(lookup.z).toBe("/z.png");
    expect(lookup["bg-1"]).toMatch(/bg\.jpeg$/);
    expect(lookup["icon-1"]).toMatch(/icon\.png$/);
    expect(lookup).not.toHaveProperty("unrelated");
    expect(lookup["_seed/kronos-bg"]).toBeTruthy();
  });
});

describe("resolveEffectiveChapterTheme", () => {
  const db = createFakeThemeDb();
  beforeEach(() => db.reset());

  it("returns 'none' when the chapter has neither a row nor a requested preset", async () => {
    const result = await resolveEffectiveChapterTheme(db.client as never, CHAPTER);
    expect(result).toEqual({ source: "none", presetId: null, name: "No theme", theme: null });
  });

  it("uses the materialised row (with parsed settings) and labels it with the active preset", async () => {
    const active = db.addPreset({ chapterId: CHAPTER, name: "LT19", isActive: true });
    db.addPreset({ chapterId: CHAPTER, name: "LT20" });
    db.theme = rowTheme({ colorPrimary: "#C8102E" }, { chromeMode: "BASE_LAYOUT", fontFamily: "Arial" });

    const result = await resolveEffectiveChapterTheme(db.client as never, CHAPTER);

    expect(result.source).toBe("row");
    expect(result.presetId).toBe(active.id);
    expect(result.name).toBe("LT19");
    expect(result.theme?.colorPrimary).toBe("#C8102E");
    expect(result.theme?.settings).toMatchObject({ chromeMode: "BASE_LAYOUT", fontFamily: "Arial", layoutOverrides: {} });
  });

  it("a row with no active preset is 'chapter-theme'; null settings parse to LEGACY defaults", async () => {
    db.theme = rowTheme({ settings: null });
    const result = await resolveEffectiveChapterTheme(db.client as never, CHAPTER);
    expect(result.presetId).toBeNull();
    expect(result.theme?.settings.chromeMode).toBe("LEGACY");
    expect(buildChapterThemePayload(result).id).toBe("chapter-theme");
  });

  it("renders a requested preset in memory from its brand, ignoring the row, without writing anything", async () => {
    db.theme = rowTheme({ colorPrimary: "#C8102E" });
    const preset = db.addPreset({
      chapterId: CHAPTER,
      name: "LT20",
      brand: {
        colorPrimary: "#3B48AE",
        colorText: "#25282B",
        settings: { chromeMode: "BASE_LAYOUT", fontFamily: "Arial", pageNumber: null, replaceBackgroundAssetIds: [], layoutOverrides: {} },
      },
    });
    const before = JSON.stringify({ theme: db.theme, presets: db.presets });

    const result = await resolveEffectiveChapterTheme(db.client as never, CHAPTER, preset.id as string);

    expect(result).toMatchObject({ source: "preset", presetId: preset.id, name: "LT20" });
    expect(result.theme?.colorPrimary).toBe("#3B48AE");
    expect(result.theme?.colorText).toBe("#25282B");
    // Unmentioned columns fall back to the column defaults, not to the stored row.
    expect(result.theme?.headerEnabled).toBe(true);
    expect(result.theme?.settings.chromeMode).toBe("BASE_LAYOUT");
    expect(buildChapterThemePayload(result)).toMatchObject({ id: preset.id, name: "LT20", chromeMode: "BASE_LAYOUT" });
    expect(JSON.stringify({ theme: db.theme, presets: db.presets })).toBe(before);
  });

  it("throws a typed error for an unknown preset id and for another chapter's preset", async () => {
    const foreign = db.addPreset({ chapterId: OTHER, name: "Foreign" });
    await expect(resolveEffectiveChapterTheme(db.client as never, CHAPTER, "nope")).rejects.toBeInstanceOf(ChapterThemePresetNotFoundError);
    await expect(resolveEffectiveChapterTheme(db.client as never, CHAPTER, foreign.id as string)).rejects.toBeInstanceOf(ChapterThemePresetNotFoundError);
  });

  it("tolerates a database double that has no theme tables", async () => {
    await expect(resolveEffectiveChapterTheme({} as never, CHAPTER)).resolves.toMatchObject({ source: "none" });
  });
});

describe("job fingerprint", () => {
  const base = { chapterId: CHAPTER, attachments: [], rendererVersion: "test-build" };

  it("changes when the chapter theme changes and not otherwise", () => {
    const lt19 = buildChapterThemePayload(effective(rowTheme({ colorPrimary: "#C8102E" }, { chromeMode: "BASE_LAYOUT" })));
    const lt20 = buildChapterThemePayload(effective(rowTheme({ colorPrimary: "#3B48AE" }, { chromeMode: "BASE_LAYOUT" })));
    const legacy = buildChapterThemePayload(effective(rowTheme()));

    const fp = (themePayload: object) => createPptJobFingerprint({ ...base, payload: { slides: {}, chapter_theme: themePayload } });

    expect(fp(lt19)).toBe(fp({ ...lt19 }));
    expect(fp(lt19)).not.toBe(fp(lt20));
    expect(fp(lt19)).not.toBe(fp(legacy));
  });
});
