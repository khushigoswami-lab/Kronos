/**
 * Form-side helpers for the structured theme settings (`ChapterThemeSettings`) edited in the Theme
 * tab. Pure functions so the clamping rules are easy to test.
 */
import type { ChapterThemeSettings, PageNumberSettings } from "@/lib/ppt/chapter-theme-settings";

export const SLIDE_WIDTH_IN = 13.333;
export const SLIDE_HEIGHT_IN = 7.5;

/** Suggestions for the theme font box (any installed font name is accepted). */
export const FONT_SUGGESTIONS = ["Arial", "Calibri", "Montserrat"] as const;

export const TIMER_FONTS = ["Calibri", "Arial", "Georgia", "Poppins", "JetBrains Mono"] as const;

export const TIMER_SHAPE_OPTIONS = [
  { value: "rect", label: "Rectangle" },
  { value: "rounded", label: "Rounded" },
  { value: "circle", label: "Circle" },
  { value: "snip-top-left", label: "Snipped corner" },
] as const;

/** A neutral starting point when page numbers are switched on for the first time. */
export const DEFAULT_PAGE_NUMBER: PageNumberSettings = {
  enabled: true,
  xIn: 11.8,
  yIn: 6.9,
  widthIn: 0.8,
  heightIn: 0.4,
  fontSizePt: 18,
  color: "#000000",
  bold: false,
  align: "right",
  minDigits: 1,
  iconAssetId: null,
  iconXIn: null,
  iconYIn: null,
  iconWidthIn: null,
  iconHeightIn: null,
};

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), Math.max(min, max));
}

/**
 * Applies a patch to the page-number settings and keeps the boxes valid for the schema
 * (inside the 13.333 x 7.5 slide). Only the fields named in the patch are adjusted.
 */
export function mergePageNumber(
  current: PageNumberSettings | null,
  patch: Partial<PageNumberSettings>,
): PageNumberSettings {
  const next: PageNumberSettings = { ...(current ?? DEFAULT_PAGE_NUMBER), ...patch };

  if ("widthIn" in patch) next.widthIn = clamp(next.widthIn, 0.01, SLIDE_WIDTH_IN - next.xIn);
  if ("heightIn" in patch) next.heightIn = clamp(next.heightIn, 0.01, SLIDE_HEIGHT_IN - next.yIn);
  if ("xIn" in patch) next.xIn = clamp(next.xIn, 0, SLIDE_WIDTH_IN - next.widthIn);
  if ("yIn" in patch) next.yIn = clamp(next.yIn, 0, SLIDE_HEIGHT_IN - next.heightIn);
  if ("fontSizePt" in patch) next.fontSizePt = clamp(next.fontSizePt, 6, 96);

  if (next.iconAssetId !== null) {
    const w = clamp(next.iconWidthIn ?? 0.3, 0.01, SLIDE_WIDTH_IN);
    const h = clamp(next.iconHeightIn ?? 0.3, 0.01, SLIDE_HEIGHT_IN);
    next.iconWidthIn = "iconWidthIn" in patch ? clamp(w, 0.01, SLIDE_WIDTH_IN - (next.iconXIn ?? 0)) : w;
    next.iconHeightIn = "iconHeightIn" in patch ? clamp(h, 0.01, SLIDE_HEIGHT_IN - (next.iconYIn ?? 0)) : h;
    next.iconXIn = clamp(next.iconXIn ?? 0, 0, SLIDE_WIDTH_IN - next.iconWidthIn);
    next.iconYIn = clamp(next.iconYIn ?? 0, 0, SLIDE_HEIGHT_IN - next.iconHeightIn);
  }
  return next;
}

/** Sets the page-number icon with a small box just right of the number box. */
export function withPageNumberIcon(current: PageNumberSettings | null, assetId: string): PageNumberSettings {
  const base = current ?? DEFAULT_PAGE_NUMBER;
  const size = 0.3;
  return mergePageNumber(base, {
    iconAssetId: assetId,
    iconWidthIn: size,
    iconHeightIn: size,
    iconXIn: base.xIn + base.widthIn + 0.05,
    iconYIn: base.yIn,
  });
}

export function withoutPageNumberIcon(current: PageNumberSettings): PageNumberSettings {
  return { ...current, iconAssetId: null, iconXIn: null, iconYIn: null, iconWidthIn: null, iconHeightIn: null };
}

/** Raw stored settings spread with a patch, so keys this form does not know are kept. */
export function patchStoredSettings(
  stored: Record<string, unknown> | null | undefined,
  patch: Partial<ChapterThemeSettings>,
): Record<string, unknown> {
  return { ...(stored ?? {}), ...patch };
}
