import type { MasterLayoutDocument } from "./master-layout";
import {
  resolveSlideBackground,
  type SlideBackgroundTheme,
} from "./resolve-slide-background";

/** Every LayoutAsset id a resolved document references — background image
 * plus any image elements — so the caller knows which assets to look up
 * before sending the document to ppt-service. De-duplicated, order-stable. */
export function collectDocumentAssetIds(
  doc: MasterLayoutDocument | null,
  theme?: SlideBackgroundTheme,
): string[] {
  if (!doc) return [];
  const ids = new Set<string>();
  const background = resolveSlideBackground(doc.background, theme);
  if (background.type === "image" && background.assetId && !background.assetId.startsWith("_seed/")) {
    ids.add(background.assetId);
  }
  for (const el of doc.elements) {
    if (el.type === "image") ids.add(el.assetId);
    if (el.type === "media") {
      if (el.assetId) ids.add(el.assetId);
      if (el.posterAssetId) ids.add(el.posterAssetId);
    }
  }
  for (const slot of doc.slots) {
    if (slot.kind === "photo_grid" && Array.isArray(slot.overrideImages)) {
      for (const imgId of slot.overrideImages) {
        if (imgId && typeof imgId === "string") ids.add(imgId);
      }
    }
  }
  return [...ids];
}
