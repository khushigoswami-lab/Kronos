import path from "path";

// LayoutAsset files land at public/uploads/layouts/<chapterId>/<filename>
// (see src/app/api/uploads/layout-asset/route.ts). ppt-service needs
// absolute filesystem paths, not web URLs, to embed images via python-pptx.

const SEED_ASSETS_MAP: Record<string, string> = {
  "_seed/kronos-bg": "kronos-bg.jpeg",
  "_seed/kronos-header": "kronos-header.png",
  "_seed/kronos-footer": "kronos-footer.png",
};

export function buildLayoutAssetLookup(
  assets: Array<{ id: string; chapterId: string; filename: string }>,
): Record<string, string> {
  const lookup: Record<string, string> = {};

  // Add seed assets
  for (const [seedId, filename] of Object.entries(SEED_ASSETS_MAP)) {
    lookup[seedId] = path.join(
      process.cwd(),
      "public",
      "static",
      "seed-assets",
      filename,
    );
  }

  // Add uploaded chapter assets
  for (const asset of assets) {
    lookup[asset.id] = path.join(
      process.cwd(),
      "public",
      "uploads",
      "layouts",
      asset.chapterId,
      asset.filename,
    );
  }
  return lookup;
}

export function buildLayoutAssetDimensions(
  assets: Array<{ id: string; width: number; height: number }>,
): Record<string, { width: number; height: number }> {
  const dims: Record<string, { width: number; height: number }> = {};
  for (const asset of assets) {
    dims[asset.id] = { width: asset.width, height: asset.height };
  }
  return dims;
}
