import type { MasterLayoutDocument } from "./master-layout";

/** Every LayoutAsset id a resolved document references — background image
 * plus any image elements — so the caller knows which assets to look up
 * before sending the document to ppt-service. De-duplicated, order-stable. */
export function collectDocumentAssetIds(doc: MasterLayoutDocument | null): string[] {
  if (!doc) return [];
  const ids = new Set<string>();
  if (doc.background.type === "image") ids.add(doc.background.assetId);
  for (const el of doc.elements) {
    if (el.type === "image") ids.add(el.assetId);
  }
  return [...ids];
}
