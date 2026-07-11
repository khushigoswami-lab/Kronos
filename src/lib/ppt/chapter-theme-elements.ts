import type { ChapterTheme } from "@prisma/client";
import type { MasterLayoutDocument, LayoutElement, LayoutBackground } from "./master-layout";
import { SLIDE_W_INCHES, SLIDE_H_INCHES } from "./master-layout";
import { defaultLayoutDocument } from "./layout-defaults";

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

export interface AssetDimensions {
  width: number;
  height: number;
}

interface LogoEntry {
  assetId: string;
  xIn: number;
  yIn: number;
  widthIn: number;
  opacity: number | null;
}

function normalizeLogos(theme: ChapterTheme): LogoEntry[] {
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

export function mergeChapterThemeIntoDocument(
  doc: MasterLayoutDocument | null,
  theme: ChapterTheme | null | undefined,
  assetDimensions: Record<string, AssetDimensions>,
): MasterLayoutDocument | null {
  // Nothing to merge — preserve `null` as-is. A null resolved document means
  // "truly blank, no chrome at all" (resolveEffectiveLayout's contract); a
  // chapter with no branding enabled must not have that turned into a
  // fabricated blank document just because a merge function touched it.
  if (!theme) return doc;

  const brandElements: LayoutElement[] = [];
  let backgroundOverride: LayoutBackground | null = null;

  if (theme.bgEnabled && theme.bgAssetId) {
    backgroundOverride = {
      type: "image",
      assetId: theme.bgAssetId,
      fit: (theme.bgFit as "fill" | "cover" | "contain" | null) ?? "cover",
    };
  }

  if (theme.headerEnabled && theme.headerAssetId) {
    brandElements.push({
      id: "chapter-theme-header",
      type: "image",
      bbox: { x: 0, y: 0, w: SLIDE_W_INCHES, h: theme.headerHeightIn ?? DEFAULT_HEADER_HEIGHT_IN },
      assetId: theme.headerAssetId,
      ...(theme.headerOpacity != null ? { opacity: theme.headerOpacity } : {}),
    });
  }

  if (theme.footerEnabled && theme.footerAssetId) {
    const h = theme.footerHeightIn ?? DEFAULT_FOOTER_HEIGHT_IN;
    brandElements.push({
      id: "chapter-theme-footer",
      type: "image",
      bbox: { x: 0, y: SLIDE_H_INCHES - h, w: SLIDE_W_INCHES, h },
      assetId: theme.footerAssetId,
      ...(theme.footerOpacity != null ? { opacity: theme.footerOpacity } : {}),
    });
  }

  const logos = normalizeLogos(theme);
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

  if (brandElements.length === 0 && !backgroundOverride) {
    return doc;
  }

  const base = doc ?? defaultLayoutDocument();
  return {
    ...base,
    background: backgroundOverride ?? base.background,
    elements: [...brandElements, ...base.elements],
  };
}
