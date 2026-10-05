import type { MasterLayoutDocument, LayoutElement } from "./master-layout";
import { SLIDE_W_INCHES, SLIDE_H_INCHES } from "./master-layout";
import { defaultLayoutDocument } from "./layout-defaults";
import { resolveSlideBackground } from "./resolve-slide-background";
import { managedLayoutHasTimerBinding, resolveManagedLayoutGeometry } from "./managed-layout-geometry";
import { baseLayoutSettings, type ChapterThemeSettings } from "./chapter-theme-settings";

// Structural subset of the ChapterTheme fields this module reads — narrower
// than @prisma/client's ChapterTheme so both the server (real Prisma rows)
// and the browser (useChapterTheme's plain ChapterThemeData, which has no
// updatedAt/updatedBy) can call mergeChapterThemeIntoDocument without either
// side depending on Prisma's generated types.
export interface ChapterThemeBrandFields {
  logoAssetId: string | null;
  logoXIn: number | null;
  logoYIn: number | null;
  logoWidthIn: number | null;
  logoOpacity: number | null;
  logo2AssetId: string | null;
  logo2XIn: number | null;
  logo2YIn: number | null;
  logo2WidthIn: number | null;
  logo2Opacity: number | null;
  logos: unknown;
  headerAssetId: string | null;
  headerHeightIn: number | null;
  headerEnabled: boolean;
  headerOpacity: number | null;
  footerAssetId: string | null;
  footerHeightIn: number | null;
  footerEnabled: boolean;
  footerOpacity: number | null;
  bgAssetId: string | null;
  bgFit: string | null;
  bgEnabled: boolean;
  colorPrimary: string | null;
  colorSecondary: string | null;
  headerText: string | null;
  headerTextColor: string | null;
  headerTextSize: number | null;
  headerTextBold: boolean;
  headerTextItalic: boolean;
  headerTextXIn: number | null;
  headerTextYIn: number | null;
  footerText: string | null;
  footerTextColor: string | null;
  footerTextSize: number | null;
  footerTextBold: boolean;
  footerTextItalic: boolean;
  footerTextXIn: number | null;
  footerTextYIn: number | null;
  timerEnabled: boolean;
  timerSeconds: number | null;
  timerXIn: number | null;
  timerYIn: number | null;
  timerSizeIn: number | null;
  timerBgColor: string | null;
  timerTextColor: string | null;
  timerBorderRadius: number | null;
  timerShape: string | null;
  timerFontFamily: string | null;
  /**
   * Raw `ChapterTheme.settings` (or its parsed form). Absent / null / `chromeMode: 'LEGACY'` keeps
   * every behaviour below exactly as it was; only `chromeMode: 'BASE_LAYOUT'` changes anything.
   */
  settings?: unknown;
}

// Chapter-wide branding (logo/header/footer/background from the /layouts
// "Theme > Brand" panel) was, until now, saved to ChapterTheme but never
// consumed by anything that actually renders a slide — not the canvas
// preview, not the real PPTX export. This merges it into the resolved
// per-slide MasterLayoutDocument (chapter-active snapshot or slide
// override) as synthetic elements, so it flows through the same
// render_chrome pipeline every other element already uses.
//
// Brand elements are prepended so an admin's own per-layout customization
// (added later in doc.elements) always draws on top of the base branding.

const DEFAULT_HEADER_HEIGHT_IN = 0.6;
const DEFAULT_FOOTER_HEIGHT_IN = 0.4;
const DEFAULT_TIMER_SIZE_IN = 1.0;
const DEFAULT_TIMER_X_IN = 6.0;
const DEFAULT_TIMER_Y_IN = 3.0;
const DEFAULT_TIMER_BORDER_RADIUS = 0.08;

export interface AssetDimensions {
  width: number;
  height: number;
}

export interface LogoEntry {
  assetId: string;
  xIn: number;
  yIn: number;
  widthIn: number;
  opacity: number | null;
}

export function normalizeLogos(theme: ChapterThemeBrandFields): LogoEntry[] {
  const raw = theme.logos as unknown;
  if (Array.isArray(raw) && raw.length > 0) {
    return raw as LogoEntry[];
  }
  const migrated: LogoEntry[] = [];
  if (theme.logoAssetId) {
    migrated.push({
      assetId: theme.logoAssetId,
      xIn: theme.logoXIn ?? 0.5,
      yIn: theme.logoYIn ?? 6.0,
      widthIn: theme.logoWidthIn ?? 1.5,
      opacity: theme.logoOpacity ?? null,
    });
  }
  if (theme.logo2AssetId) {
    migrated.push({
      assetId: theme.logo2AssetId,
      xIn: theme.logo2XIn ?? 2.5,
      yIn: theme.logo2YIn ?? 6.0,
      widthIn: theme.logo2WidthIn ?? 1.5,
      opacity: theme.logo2Opacity ?? null,
    });
  }
  return migrated;
}

export interface MergeThemeOptions {
  showTimer?: boolean;
}

/** LT19 chrome rasters bundled with the app; BASE_LAYOUT themes paint their own chrome instead. */
const SEED_CHROME_ASSET_IDS: readonly string[] = [
  "_seed/kronos-bg",
  "_seed/kronos-header",
  "_seed/kronos-footer",
];

/**
 * BASE_LAYOUT only: a layout background image listed in `replaceBackgroundAssetIds` becomes the
 * theme background, and image elements with those ids (plus the seed LT19 chrome) are dropped.
 * Returns `doc` itself when there is nothing to change.
 */
export function applyBaseLayoutDocumentRules(
  doc: MasterLayoutDocument | null,
  settings: Pick<ChapterThemeSettings, "replaceBackgroundAssetIds">,
): MasterLayoutDocument | null {
  if (!doc) return doc;
  const replaced = new Set<string>([...settings.replaceBackgroundAssetIds, ...SEED_CHROME_ASSET_IDS]);
  const background =
    doc.background.type === "image" && doc.background.assetId && settings.replaceBackgroundAssetIds.includes(doc.background.assetId)
      ? ({ type: "theme" } as const)
      : doc.background;
  const elements = doc.elements.filter((element) => !(element.type === "image" && replaced.has(element.assetId)));
  if (background === doc.background && elements.length === doc.elements.length) return doc;
  return { ...doc, background, elements };
}

/** True when the theme selects BASE_LAYOUT chrome (see {@link ChapterThemeBrandFields.settings}). */
export function themeUsesBaseLayout(theme: { settings?: unknown } | null | undefined): boolean {
  return baseLayoutSettings(theme?.settings) !== null;
}

export function mergeChapterThemeIntoDocument(
  sourceDoc: MasterLayoutDocument | null,
  theme: ChapterThemeBrandFields | null | undefined,
  assetDimensions: Record<string, AssetDimensions>,
  options?: MergeThemeOptions,
): MasterLayoutDocument | null {
  // BASE_LAYOUT: the header / footer / logos / background are painted into the deck's base slide
  // layout by the renderer, so none of them is emitted as a per-slide element below.
  const baseLayout = baseLayoutSettings(theme?.settings);
  const doc = baseLayout ? applyBaseLayoutDocumentRules(sourceDoc, baseLayout) : sourceDoc;
  // Nothing to merge — preserve `null` as-is. A null resolved document means
  // "truly blank, no chrome at all" (resolveEffectiveLayout's contract); a
  // chapter with no branding enabled must not have that turned into a
  // fabricated blank document just because a merge function touched it.
  const geometry = doc
    ? resolveManagedLayoutGeometry(doc, {
        headerEnabled: theme?.headerEnabled,
        headerHeightIn: theme?.headerHeightIn,
        headerAssetId: theme?.headerAssetId,
        headerText: theme?.headerText,
        headerTextXIn: theme?.headerTextXIn,
        headerTextYIn: theme?.headerTextYIn,
        footerEnabled: theme?.footerEnabled,
        footerHeightIn: theme?.footerHeightIn,
        footerAssetId: theme?.footerAssetId,
        footerText: theme?.footerText,
        footerTextXIn: theme?.footerTextXIn,
        footerTextYIn: theme?.footerTextYIn,
        timerEnabled: theme?.timerEnabled,
        timerXIn: theme?.timerXIn,
        timerYIn: theme?.timerYIn,
        timerSizeIn: theme?.timerSizeIn,
        logos: theme ? normalizeLogos(theme) : [],
        assetDimensions,
      })
    : null;

  // `chromeMode: none` is an explicit full-slide media contract. It must not
  // inherit even a timer or a background while passing through the normal
  // chapter theme composer. The PPT renderer receives this same metadata and
  // applies the matching no-chrome behavior at export time.
  if (geometry?.suppressChapterChrome) return geometry.document;

  const geometricallyResolvedDocument = geometry?.document ?? doc;
  if (!theme) return geometricallyResolvedDocument;

  const brandElements: LayoutElement[] = [];

  if (!baseLayout && theme.headerEnabled) {
    const headerBbox = {
      x: 0,
      y: 0,
      w: SLIDE_W_INCHES,
      h: theme.headerHeightIn ?? DEFAULT_HEADER_HEIGHT_IN,
    };
    if (theme.headerAssetId) {
      brandElements.push({
        id: "chapter-theme-header",
        type: "image",
        bbox: headerBbox,
        assetId: theme.headerAssetId,
        ...(theme.headerOpacity != null ? { opacity: theme.headerOpacity } : {}),
      });
    }
  }

  if (!baseLayout && theme.footerEnabled) {
    const h = theme.footerHeightIn ?? DEFAULT_FOOTER_HEIGHT_IN;
    const footerBbox = { x: 0, y: SLIDE_H_INCHES - h, w: SLIDE_W_INCHES, h };
    if (theme.footerAssetId) {
      brandElements.push({
        id: "chapter-theme-footer",
        type: "image",
        bbox: footerBbox,
        assetId: theme.footerAssetId,
        ...(theme.footerOpacity != null ? { opacity: theme.footerOpacity } : {}),
      });
    }
  }

  if (!baseLayout && theme.headerText) {
    const w = SLIDE_W_INCHES * 0.6;
    brandElements.push({
      id: "chapter-theme-header-text",
      type: "text",
      bbox: {
        x: theme.headerTextXIn ?? (SLIDE_W_INCHES - w) / 2,
        y: theme.headerTextYIn ?? 0,
        w,
        h: theme.headerHeightIn ?? DEFAULT_HEADER_HEIGHT_IN,
      },
      text: theme.headerText,
      font: {
        family: "Calibri",
        size: theme.headerTextSize ?? 12,
        weight: theme.headerTextBold ? 700 : 400,
        color: theme.headerTextColor ?? "#FFFFFF",
        italic: theme.headerTextItalic ?? false,
      },
      align: "center",
      verticalAlign: "middle",
    });
  }

  if (!baseLayout && theme.footerText) {
    const footerH = theme.footerHeightIn ?? DEFAULT_FOOTER_HEIGHT_IN;
    const w = SLIDE_W_INCHES * 0.6;
    brandElements.push({
      id: "chapter-theme-footer-text",
      type: "text",
      bbox: {
        x: theme.footerTextXIn ?? (SLIDE_W_INCHES - w) / 2,
        y: theme.footerTextYIn ?? SLIDE_H_INCHES - footerH,
        w,
        h: footerH,
      },
      text: theme.footerText,
      font: {
        family: "Calibri",
        size: theme.footerTextSize ?? 12,
        weight: theme.footerTextBold ? 700 : 400,
        color: theme.footerTextColor ?? "#FFFFFF",
        italic: theme.footerTextItalic ?? false,
      },
      align: "center",
      verticalAlign: "middle",
    });
  }

  const logos = baseLayout ? [] : normalizeLogos(theme);
  logos.forEach((logo, i) => {
    const dims = assetDimensions[logo.assetId];
    const heightIn =
      dims && dims.width > 0 ? logo.widthIn * (dims.height / dims.width) : logo.widthIn;
    brandElements.push({
      id: `chapter-theme-logo-${i}`,
      type: "image",
      bbox: { x: logo.xIn, y: logo.yIn, w: logo.widthIn, h: heightIn },
      assetId: logo.assetId,
      ...(logo.opacity != null ? { opacity: logo.opacity } : {}),
    });
  });

  const docHasTimer = geometricallyResolvedDocument?.elements?.some((e) => (e.type as string) === "timer" || e.id?.includes("timer")) ?? false;
  const shouldRenderTimer = doc?.meta?.managedLayout
    ? theme.timerEnabled === true && !managedLayoutHasTimerBinding(doc)
    : theme.timerEnabled === true || docHasTimer || Boolean(options?.showTimer);
  if (shouldRenderTimer) {
    const size = theme.timerSizeIn ?? DEFAULT_TIMER_SIZE_IN;
    const x = theme.timerXIn ?? DEFAULT_TIMER_X_IN;
    const y = theme.timerYIn ?? DEFAULT_TIMER_Y_IN;
    const bgColor = theme.timerBgColor ?? "#000000";
    const textColor = theme.timerTextColor ?? "#FFFFFF";
    const bbox = { x, y, w: size, h: size };

    if (theme.timerShape === "circle") {
      brandElements.push({
        id: "chapter-theme-timer-bg",
        type: "ellipse",
        bbox,
        fill: { type: "solid", color: bgColor },
      });
    } else {
      brandElements.push({
        id: "chapter-theme-timer-bg",
        type: "rect",
        bbox,
        fill: { type: "solid", color: bgColor },
        cornerRadius: (theme.timerBorderRadius ?? DEFAULT_TIMER_BORDER_RADIUS) * size,
      });
    }

    brandElements.push({
      id: "chapter-theme-timer-text",
      type: "text",
      bbox,
      text: String(theme.timerSeconds ?? 30),
      font: { family: theme.timerFontFamily ?? "Calibri", size: Math.round(size * 40), weight: 700, color: textColor },
      align: "center",
      verticalAlign: "middle",
    });
  }

  const base = geometricallyResolvedDocument ?? defaultLayoutDocument();
  const resolvedBackground = resolveSlideBackground(base.background, theme, { baseLayout: Boolean(baseLayout) });
  const backgroundChanged =
    JSON.stringify(resolvedBackground) !== JSON.stringify(base.background);

  if (brandElements.length === 0 && !backgroundChanged) {
    return geometricallyResolvedDocument;
  }

  return {
    ...base,
    background: resolvedBackground,
    elements: [...brandElements, ...base.elements],
  };
}
