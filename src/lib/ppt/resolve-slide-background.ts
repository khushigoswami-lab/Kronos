import type { LayoutBackground } from "./master-layout";

export type SlideBackgroundTheme = {
  bgEnabled?: boolean;
  bgAssetId?: string | null;
  bgFit?: string | null;
} | null | undefined;

/**
 * Per-slide background wins. The chapter Theme bgAssetId (including the
 * built-in BNI starburst _seed/kronos-bg) is used when the slide has no
 * explicit background set (`{ type: "theme" }` or no type).
 */
export function resolveSlideBackground(
  slideBackground: LayoutBackground,
  theme: SlideBackgroundTheme,
): LayoutBackground {
  if (slideBackground.type === "color") {
    return slideBackground;
  }
  if (slideBackground.type === "image") {
    if (!slideBackground.assetId) {
      return { type: "theme" };
    }
    return slideBackground;
  }

  // type === "theme" or undefined — delegate to chapter theme background.
  if (theme?.bgAssetId && theme.bgEnabled !== false) {
    const fit =
      theme.bgFit === "fill" || theme.bgFit === "contain" || theme.bgFit === "cover"
        ? theme.bgFit
        : "cover";
    return { type: "image", assetId: theme.bgAssetId, fit };
  }

  // Fallback to the default BNI sunburst background instead of a solid white block,
  // because chapters without a custom theme should still get the standard branding.
  return { type: "image", assetId: "_seed/kronos-bg", fit: "cover" };
}
