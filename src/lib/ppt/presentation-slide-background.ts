import type { LayoutBackground } from "./master-layout";
import type { PresentationBackground } from "./presentation";
import {
  resolveSlideBackground,
  type SlideBackgroundTheme,
} from "./resolve-slide-background";

type LayoutImageBackground = Extract<LayoutBackground, { type: "image" }>;

export type ResolvedPresentationBackground =
  | Extract<LayoutBackground, { type: "color" }>
  | (LayoutImageBackground & { url?: string });

const WHITE_BACKGROUND: Extract<LayoutBackground, { type: "color" }> = {
  type: "color",
  value: "#FFFFFF",
};

export function resolvePresentationSlideBackground(
  slideBackground: PresentationBackground | undefined,
  masterBackground: LayoutBackground | undefined,
  theme: SlideBackgroundTheme,
): ResolvedPresentationBackground {
  const source = slideBackground ?? masterBackground ?? WHITE_BACKGROUND;
  const { layoutBackground, urlOnly } = toLayoutBackground(source);
  const resolved = resolveSlideBackground(layoutBackground, theme);

  if (urlOnly && resolved.type === "image" && resolved.assetId === urlOnly.url) {
    return { type: "image", url: urlOnly.url, fit: resolved.fit };
  }

  if (resolved.type === "theme") {
    return WHITE_BACKGROUND;
  }

  return resolved;
}

function toLayoutBackground(
  background: PresentationBackground | LayoutBackground,
): { layoutBackground: LayoutBackground; urlOnly?: { url: string } } {
  if (background.type === "color" || background.type === "theme") {
    return { layoutBackground: background };
  }

  if (background.assetId) {
    return {
      layoutBackground: {
        type: "image",
        assetId: background.assetId,
        fit: background.fit,
      },
    };
  }

  if ("url" in background && background.url) {
    return {
      layoutBackground: {
        type: "image",
        assetId: background.url,
        fit: background.fit,
      },
      urlOnly: { url: background.url },
    };
  }

  return {
    layoutBackground: {
      type: "image",
      fit: background.fit,
    },
  };
}
