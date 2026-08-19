import type { LayoutBackground } from "./master-layout";

export type SlideBackgroundTheme = {
  bgEnabled?: boolean;
  bgAssetId?: string | null;
  bgFit?: string | null;
} | null | undefined;

/**
 * Per-slide background wins. The chapter Theme image is used only when the
 * slide explicitly opts in with `{ type: "theme" }`.
 */
export function resolveSlideBackground(
  slideBackground: LayoutBackground,
  theme: SlideBackgroundTheme,
): LayoutBackground {
  if (slideBackground.type === "color") {
    return slideBackground;
  }
  if (slideBackground.type === "image") {
    if (!slideBackground.assetId || slideBackground.assetId === "_seed/kronos-bg") {
      return { type: "color", value: "#FFFFFF" };
    }
    return slideBackground;
  }

  if (theme?.bgAssetId && theme.bgEnabled !== false) {
    const fit =
      theme.bgFit === "fill" || theme.bgFit === "contain" || theme.bgFit === "cover"
        ? theme.bgFit
        : "cover";
    return { type: "image", assetId: theme.bgAssetId, fit };
  }

  return { type: "color", value: "#FFFFFF" };
}
