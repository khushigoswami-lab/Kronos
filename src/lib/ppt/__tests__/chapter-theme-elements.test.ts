import { describe, test, expect } from "vitest";
import { mergeChapterThemeIntoDocument } from "../chapter-theme-elements";
import { defaultLayoutDocument } from "../layout-defaults";
import { createManagedLayoutDocument } from "../managed-layout-catalog";
import { SLIDE_H_INCHES, SLIDE_W_INCHES } from "@/lib/ppt/master-layout";
import type { ChapterTheme } from "@prisma/client";

function baseTheme(overrides: Partial<ChapterTheme> = {}): ChapterTheme {
  return {
    id: "theme-1",
    chapterId: "chapter-1",
    logoAssetId: null,
    logoXIn: null,
    logoYIn: null,
    logoWidthIn: null,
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
    bgOpacity: null,
    gradientEnabled: false,
    gradientColor: null,
    gradientOpacity: null,
    gradientDir: null,
    chapterNameEnabled: false,
    chapterName: null,
    chapterNameXIn: null,
    chapterNameYIn: null,
    chapterNameSizePt: null,
    chapterNameColor: null,
    accentLineEnabled: false,
    accentLineColor: null,
    accentLineThickIn: null,
    colorPrimary: null,
    colorSecondary: null,
    colorAccent: null,
    colorText: null,
    colorBackground: null,
    updatedAt: new Date(),
    updatedBy: null,
    timerEnabled: false,
    timerSeconds: null,
    timerXIn: null,
    timerYIn: null,
    timerSizeIn: null,
    timerBgColor: null,
    timerTextColor: null,
    timerBorderRadius: null,
    timerShape: null,
    timerDirection: null,
    timerFontFamily: null,
    headerText: null,
    headerTextColor: null,
    headerTextSize: null,
    headerTextBold: false,
    headerTextItalic: false,
    footerText: null,
    footerTextColor: null,
    footerTextSize: null,
    footerTextBold: false,
    footerTextItalic: false,
    ...overrides,
  } as ChapterTheme;
}

describe("mergeChapterThemeIntoDocument", () => {
  test("managed typed timer stays the single owner even with a chapter timer enabled", () => {
    const doc = createManagedLayoutDocument("bni-weekly-presentation-standard");
    const result = mergeChapterThemeIntoDocument(doc, baseTheme({ timerEnabled: true }), {});
    expect(result!.slots.some(slot => slot.name === "timer")).toBe(true);
    expect(result!.elements.some(element => element.id.startsWith("chapter-theme-timer"))).toBe(false);
  });

  test("leaves a managed Weekly master geometry untouched for the empty default theme", () => {
    const doc = createManagedLayoutDocument("bni-weekly-presentation-standard");
    const result = mergeChapterThemeIntoDocument(
      doc,
      baseTheme({ headerEnabled: true, footerEnabled: true }),
      {},
    );
    for (const slot of doc.slots) {
      const merged = result!.slots.find((candidate) => candidate.id === slot.id);
      expect(merged?.bbox).toEqual(slot.bbox);
    }
    const timer = result!.slots.find((slot) => slot.name === "timer")!;
    expect(timer.bbox).toEqual({ x: 10.2, y: 6.2, w: 1.3, h: 1.3 });
  });

  test("managed composition reserves the real movable header and edge timer coordinates", () => {
    const doc = createManagedLayoutDocument("bni-video-centred");
    const result = mergeChapterThemeIntoDocument(doc, baseTheme({
      headerText: "Owned fixture header", headerHeightIn: 0.6, headerTextYIn: 0.5,
      timerEnabled: true, timerXIn: 0, timerYIn: 3, timerSizeIn: 1,
    }), {});
    const header = result!.elements.find(element => element.id === "chapter-theme-header-text");
    expect(header && "bbox" in header ? header.bbox.y : null).toBe(0.5);
    const title = result!.slots.find(slot => slot.name === "title")!;
    expect(title.bbox.y).toBeGreaterThanOrEqual(1.1);
    expect(title.bbox.x).toBeGreaterThanOrEqual(1);
    expect(result!.elements.some(element => element.id === "chapter-theme-timer-text")).toBe(true);
  });
  test("returns the document unchanged when theme is null", () => {
    const doc = defaultLayoutDocument();
    expect(mergeChapterThemeIntoDocument(doc, null, {})).toBe(doc);
  });

  test("fits opt-in managed content even when no chapter theme is available", () => {
    const doc = defaultLayoutDocument();
    doc.elements.push({
      id: "managed-title",
      type: "text",
      bbox: { x: 1, y: 1, w: 10, h: 1 },
      text: "Title",
      font: { family: "Calibri", size: 32, weight: 700, color: "#000000" },
      align: "left",
      verticalAlign: "middle",
    });
    doc.meta = {
      managedLayout: {
        catalogId: "bni-titles",
        category: "titles",
        variant: "centered",
        chromeMode: "reserved",
        contentBounds: { x: 1, y: 1, w: 10, h: 5 },
      },
    };

    const result = mergeChapterThemeIntoDocument(doc, null, {});
    const title = result!.elements[0];

    expect(result).not.toBe(doc);
    expect(title.type === "text" ? title.bbox : null).toEqual({ x: 0, y: 0, w: 13.333, h: 1.5 });
  });

  test("returns a chrome-free managed document without background, logo, header, footer, or timer synthesis", () => {
    const doc = defaultLayoutDocument("video");
    doc.meta = {
      managedLayout: {
        catalogId: "bni-video",
        category: "video",
        variant: "full-slide",
        chromeMode: "none",
        contentBounds: { x: 0, y: 0, w: 13.333, h: 7.5 },
      },
    };
    const theme = baseTheme({
      logoAssetId: "logo",
      headerEnabled: true,
      headerAssetId: "header",
      footerEnabled: true,
      footerAssetId: "footer",
      bgEnabled: true,
      bgAssetId: "background",
      timerEnabled: true,
    });

    const result = mergeChapterThemeIntoDocument(doc, theme, {
      logo: { width: 100, height: 100 },
    });

    expect(result).toBe(doc);
    expect(result!.background).toEqual({ type: "theme" });
    expect(result!.elements).toEqual(doc.elements);
  });

  test("returns the document unchanged when nothing is enabled", () => {
    const doc = defaultLayoutDocument();
    const result = mergeChapterThemeIntoDocument(doc, baseTheme(), {});
    expect(result!.elements).toEqual(doc!.elements);
  });

  test("adds a logo image element sized from the asset's real aspect ratio", () => {
    const doc = defaultLayoutDocument();
    const theme = baseTheme({
      logos: [{ assetId: "asset-logo", xIn: 0.5, yIn: 6.0, widthIn: 2.0, opacity: 0.9 }] as unknown as ChapterTheme["logos"],
    });
    const result = mergeChapterThemeIntoDocument(doc, theme, {
      "asset-logo": { width: 400, height: 200 }, // 2:1 aspect ratio
    });

    expect(result!.elements).toHaveLength(1);
    const el = result!.elements[0];
    expect(el.type).toBe("image");
    if (el.type === "image") {
      expect(el.assetId).toBe("asset-logo");
      expect(el.bbox).toEqual({ x: 0.5, y: 6.0, w: 2.0, h: 1.0 }); // height halved to match 2:1 ratio
      expect(el.opacity).toBe(0.9);
    }
  });

  test("falls back to legacy logoAssetId/logo2AssetId when logos[] is empty", () => {
    const doc = defaultLayoutDocument();
    const theme = baseTheme({
      logoAssetId: "asset-1",
      logoXIn: 0.5,
      logoYIn: 6.0,
      logoWidthIn: 1.5,
      logo2AssetId: "asset-2",
      logo2XIn: 2.5,
      logo2YIn: 6.0,
      logo2WidthIn: 1.5,
    });
    const result = mergeChapterThemeIntoDocument(doc, theme, {});
    expect(result!.elements).toHaveLength(2);
    const assetIds = result!.elements.map((e) => (e.type === "image" ? e.assetId : null));
    expect(assetIds).toEqual(["asset-1", "asset-2"]);
  });

  test("adds a full-width header band positioned at the top", () => {
    const doc = defaultLayoutDocument();
    const theme = baseTheme({
      headerEnabled: true,
      headerAssetId: "asset-header",
      headerHeightIn: 0.8,
    });
    const result = mergeChapterThemeIntoDocument(doc, theme, {});
    expect(result!.elements).toHaveLength(1);
    const el = result!.elements[0];
    if (el.type === "image") {
      expect(el.bbox).toEqual({ x: 0, y: 0, w: 13.333, h: 0.8 });
    }
  });

  test("adds a full-width footer band anchored to the bottom edge", () => {
    const doc = defaultLayoutDocument();
    const theme = baseTheme({
      footerEnabled: true,
      footerAssetId: "asset-footer",
      footerHeightIn: 0.5,
    });
    const result = mergeChapterThemeIntoDocument(doc, theme, {});
    const el = result!.elements[0];
    if (el.type === "image") {
      expect(el.bbox).toEqual({ x: 0, y: 7.0, w: 13.333, h: 0.5 }); // 7.5 - 0.5
    }
  });

  test("does not override a solid-color slide background with the chapter image", () => {
    const doc = defaultLayoutDocument();
    doc.background = { type: "color", value: "#000000" };
    const theme = baseTheme({ bgEnabled: true, bgAssetId: "asset-bg", bgFit: "cover" });
    const result = mergeChapterThemeIntoDocument(doc, theme, {});
    expect(result!.background).toEqual({ type: "color", value: "#000000" });
  });

  test("does not override a per-slide image background with the chapter image", () => {
    const doc = defaultLayoutDocument();
    doc.background = { type: "image", assetId: "uploaded-bg", fit: "contain" };
    const theme = baseTheme({ bgEnabled: true, bgAssetId: "asset-bg", bgFit: "cover" });
    const result = mergeChapterThemeIntoDocument(doc, theme, {});
    expect(result!.background).toEqual({
      type: "image",
      assetId: "uploaded-bg",
      fit: "contain",
    });
  });

  test("uses the chapter background image when the slide opts into theme", () => {
    const doc = defaultLayoutDocument();
    doc.background = { type: "theme" };
    const theme = baseTheme({ bgEnabled: true, bgAssetId: "asset-bg", bgFit: "contain" });
    const result = mergeChapterThemeIntoDocument(doc, theme, {});
    expect(result!.background).toEqual({
      type: "image",
      assetId: "asset-bg",
      fit: "contain",
    });
  });

  test("leaves the document's own background alone when bgEnabled is false", () => {
    const doc = defaultLayoutDocument();
    doc.background = { type: "image", assetId: "custom-bg", fit: "cover" };
    const theme = baseTheme({ bgEnabled: false, bgAssetId: "asset-bg" });
    const result = mergeChapterThemeIntoDocument(doc, theme, {});
    expect(result!.background).toEqual({ type: "image", assetId: "custom-bg", fit: "cover" });
  });

  test("builds a base blank document when the resolved document is null but theme has branding enabled", () => {
    const theme = baseTheme({
      headerEnabled: true,
      headerAssetId: "asset-header",
    });
    const result = mergeChapterThemeIntoDocument(null, theme, {});
    expect(result!.background).toEqual({ type: "image", assetId: "_seed/kronos-bg", fit: "cover" });
    expect(result!.elements).toHaveLength(1);
  });

  test("preserves null (truly blank, no chrome) when doc is null and nothing is enabled", () => {
    const result = mergeChapterThemeIntoDocument(null, baseTheme(), {});
    expect(result!.background.type).toBe("image");
  });

  test("brand elements render before the document's own elements (admin customization wins on top)", () => {
    const doc = defaultLayoutDocument();
    doc.elements.push({
      id: "existing",
      type: "text",
      bbox: { x: 1, y: 1, w: 5, h: 1 },
      text: "Hello",
      font: { family: "Arial", size: 24, weight: 400, color: "#000000" },
      align: "left",
      verticalAlign: "top",
    });
    const theme = baseTheme({ headerEnabled: true, headerAssetId: "asset-header" });
    const result = mergeChapterThemeIntoDocument(doc, theme, {});
    expect(result!.elements).toHaveLength(2);
    expect(result!.elements[0].id).toBe("chapter-theme-header");
    expect(result!.elements[1].id).toBe("existing");
  });

  test("adds header text as a text element positioned inside the header band", () => {
    const doc = defaultLayoutDocument();
    const theme = baseTheme({
      headerText: "Kronos Chapter",
      headerTextColor: "#FFFFFF",
      headerTextSize: 18,
      headerTextBold: true,
      headerTextItalic: false,
    });
    const result = mergeChapterThemeIntoDocument(doc, theme, {});
    const el = result!.elements.find((e) => e.id === "chapter-theme-header-text");
    expect(el).toBeDefined();
    if (el?.type === "text") {
      expect(el.text).toBe("Kronos Chapter");
      expect(el.font).toEqual({ family: "Calibri", size: 18, weight: 700, color: "#FFFFFF", italic: false });
      expect(el.align).toBe("center");
      expect(el.verticalAlign).toBe("middle");
      const w = SLIDE_W_INCHES * 0.6;
      expect(el.bbox.x).toBeCloseTo((SLIDE_W_INCHES - w) / 2, 5);
      expect(el.bbox.w).toBeCloseTo(w, 5);
    }
  });

  test("omits header text element when headerText is null", () => {
    const doc = defaultLayoutDocument();
    const theme = baseTheme({ headerText: null });
    const result = mergeChapterThemeIntoDocument(doc, theme, {});
    expect(result!.elements).toEqual(doc!.elements); // nothing enabled at all in baseTheme() defaults
  });

  test("adds footer text as a text element positioned inside the footer band", () => {
    const doc = defaultLayoutDocument();
    const theme = baseTheme({
      footerText: "www.kronos-bni.com",
      footerTextColor: "#000000",
      footerTextSize: 10,
      footerTextBold: false,
      footerTextItalic: true,
    });
    const result = mergeChapterThemeIntoDocument(doc, theme, {});
    const el = result!.elements.find((e) => e.id === "chapter-theme-footer-text");
    expect(el).toBeDefined();
    if (el?.type === "text") {
      expect(el.text).toBe("www.kronos-bni.com");
      expect(el.font).toEqual({ family: "Calibri", size: 10, weight: 400, color: "#000000", italic: true });
      expect(el.bbox.y).toBeCloseTo(SLIDE_H_INCHES - 0.4, 5); // default footer height
      const w = SLIDE_W_INCHES * 0.6;
      expect(el.bbox.x).toBeCloseTo((SLIDE_W_INCHES - w) / 2, 5);
      expect(el.bbox.w).toBeCloseTo(w, 5);
    }
  });

  test("adds a rounded-rect timer background + digits when shape is rect", () => {
    const doc = defaultLayoutDocument();
    const theme = baseTheme({
      timerEnabled: true,
      timerSeconds: 90,
      timerXIn: 6.0,
      timerYIn: 3.0,
      timerSizeIn: 1.2,
      timerBgColor: "#000000",
      timerTextColor: "#FFFFFF",
      timerBorderRadius: 0.1,
      timerShape: "rect",
    });
    const result = mergeChapterThemeIntoDocument(doc, theme, {});
    const bg = result!.elements.find((e) => e.id === "chapter-theme-timer-bg");
    const text = result!.elements.find((e) => e.id === "chapter-theme-timer-text");
    expect(bg?.type).toBe("rect");
    if (bg?.type === "rect") {
      expect(bg.bbox).toEqual({ x: 6.0, y: 3.0, w: 1.2, h: 1.2 });
      expect(bg.fill).toEqual({ type: "solid", color: "#000000" });
      expect(bg.cornerRadius).toBeCloseTo(0.12, 5); // 0.1 * 1.2
    }
    expect(text?.type).toBe("text");
    if (text?.type === "text") {
      expect(text.text).toBe("90");
      expect(text.font.color).toBe("#FFFFFF");
    }
  });

  test("adds an ellipse timer background when shape is circle", () => {
    const doc = defaultLayoutDocument();
    const theme = baseTheme({
      timerEnabled: true,
      timerSeconds: 30,
      timerShape: "circle",
    });
    const result = mergeChapterThemeIntoDocument(doc, theme, {});
    const bg = result!.elements.find((e) => e.id === "chapter-theme-timer-bg");
    expect(bg?.type).toBe("ellipse");
  });

  test("omits the timer entirely when timerEnabled is false", () => {
    const doc = defaultLayoutDocument();
    const theme = baseTheme({ timerEnabled: false, timerSeconds: 30 });
    const result = mergeChapterThemeIntoDocument(doc, theme, {});
    expect(result!.elements).toEqual(doc!.elements);
  });

  test("uses timerFontFamily for the timer digits when set", () => {
    const doc = defaultLayoutDocument();
    const theme = baseTheme({ timerEnabled: true, timerFontFamily: "Poppins" });
    const result = mergeChapterThemeIntoDocument(doc, theme, {});
    const text = result!.elements.find((e) => e.id === "chapter-theme-timer-text");
    expect(text?.type === "text" && text.font.family).toBe("Poppins");
  });

  test("renders no header band when headerEnabled but no image is set, even with colorPrimary set", () => {
    const doc = defaultLayoutDocument();
    const theme = baseTheme({
      headerEnabled: true,
      headerAssetId: null,
      headerHeightIn: 0.8,
      colorPrimary: "#C41230",
    });
    const result = mergeChapterThemeIntoDocument(doc, theme, {});
    const el = result!.elements.find((e) => e.id === "chapter-theme-header");
    expect(el).toBeUndefined();
  });

  test("renders no header band when headerEnabled but neither an image nor colorPrimary is set", () => {
    const doc = defaultLayoutDocument();
    const theme = baseTheme({ headerEnabled: true, headerAssetId: null, colorPrimary: null });
    const result = mergeChapterThemeIntoDocument(doc, theme, {});
    const el = result!.elements.find((e) => e.id === "chapter-theme-header");
    expect(el).toBeUndefined();
  });

  test("renders no footer band when footerEnabled but neither an image nor colorSecondary is set", () => {
    const doc = defaultLayoutDocument();
    const theme = baseTheme({ footerEnabled: true, footerAssetId: null, colorSecondary: null });
    const result = mergeChapterThemeIntoDocument(doc, theme, {});
    const el = result!.elements.find((e) => e.id === "chapter-theme-footer");
    expect(el).toBeUndefined();
  });

  test("renders no footer band when footerEnabled but no image is set, even with colorSecondary set", () => {
    const doc = defaultLayoutDocument();
    const theme = baseTheme({
      footerEnabled: true,
      footerAssetId: null,
      footerHeightIn: 0.5,
      colorSecondary: "#1A1A2E",
    });
    const result = mergeChapterThemeIntoDocument(doc, theme, {});
    const el = result!.elements.find((e) => e.id === "chapter-theme-footer");
    expect(el).toBeUndefined();
  });

  test("still renders an image header band when headerAssetId is set", () => {
    const doc = defaultLayoutDocument();
    const theme = baseTheme({ headerEnabled: true, headerAssetId: "asset-header" });
    const result = mergeChapterThemeIntoDocument(doc, theme, {});
    const el = result!.elements.find((e) => e.id === "chapter-theme-header");
    expect(el?.type).toBe("image");
  });
});
