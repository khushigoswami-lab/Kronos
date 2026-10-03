import path from "path";
import fs from "fs";

// Managed PPT layout files live in UPLOAD_DIR/private-layouts/<chapterId>.
// Public candidates remain as a rollout fallback for pre-existing records while
// the copy/hash migration proves every byte in the private namespace.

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
    const seedCandidates = [
      path.join(process.cwd(), "public", "static", "seed-assets", filename),
      path.join(process.cwd(), "static", "seed-assets", filename),
    ];
    let resolvedSeed = seedCandidates[0];
    for (const p of seedCandidates) {
      if (fs.existsSync(p)) {
        resolvedSeed = p;
        break;
      }
    }
    lookup[seedId] = resolvedSeed;
  }

  // Add uploaded chapter assets
  const envUploadDir = process.env.UPLOAD_DIR || "./uploads";
  for (const asset of assets) {
    const candidates = [
      path.resolve(envUploadDir, "private-layouts", asset.chapterId, asset.filename),
      path.join(process.cwd(), "public", "uploads", "layouts", asset.chapterId, asset.filename),
      path.resolve(envUploadDir, "layouts", asset.chapterId, asset.filename),
      path.resolve(envUploadDir, "..", "public", "uploads", "layouts", asset.chapterId, asset.filename),
      path.join(process.cwd(), "uploads", "layouts", asset.chapterId, asset.filename),
      path.join(process.cwd(), "public", "uploads", "layouts", asset.filename),
      path.resolve(envUploadDir, "layouts", asset.filename),
    ];

    let resolvedPath = candidates[0];
    for (const candidate of candidates) {
      if (fs.existsSync(candidate)) {
        resolvedPath = candidate;
        break;
      }
    }
    lookup[asset.id] = resolvedPath;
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
