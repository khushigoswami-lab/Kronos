// Pure logic for tracking and deleting slide-content asset files.
// Only deleteAssetFiles touches the filesystem (and uses an injectable fsImpl
// for testability). Asset paths must always start with /uploads/slide-content/
// — defense in depth so a bug in collectAssetPaths can never trigger an
// arbitrary-file delete.

import path from "node:path";

export const ASSET_PREFIX = "/uploads/slide-content/";

/**
 * Recursively walk any JSON value and return every string that starts with
 * the slide-content asset prefix. Returns a fresh array (no dedupe).
 *
 * @param {unknown} value
 * @returns {string[]}
 */
export function collectAssetPaths(value) {
  const out = [];
  walk(value, out);
  return out;
}

function walk(value, out) {
  if (value === null || value === undefined) return;
  if (typeof value === "string") {
    if (value.startsWith(ASSET_PREFIX)) {
      out.push(value);
    }
    return;
  }
  if (Array.isArray(value)) {
    for (const item of value) walk(item, out);
    return;
  }
  if (typeof value === "object") {
    for (const k of Object.keys(value)) {
      walk(value[k], out);
    }
  }
  // numbers, booleans, etc. → ignore
}

/**
 * Return asset paths present in oldConfig but not newConfig — i.e. orphans
 * created by the update.
 *
 * @param {unknown} oldConfig
 * @param {unknown} newConfig
 * @returns {string[]}
 */
export function diffAssetPaths(oldConfig, newConfig) {
  const oldPaths = collectAssetPaths(oldConfig);
  const newPaths = new Set(collectAssetPaths(newConfig));
  return oldPaths.filter((p) => !newPaths.has(p));
}

/**
 * Delete each asset file from disk. Defense in depth: refuses any path that
 * does not start with /uploads/slide-content/ — those go straight into
 * `failed[]` without ever calling fs.unlink.
 *
 * Missing files (ENOENT) are treated as already-cleaned and reported as
 * `skipped`. Other errors land in `failed[]`.
 *
 * @param {string[]} paths
 * @param {{ publicDir?: string, fsImpl?: { unlink: (p: string) => Promise<void> } }} [options]
 * @returns {Promise<{ deleted: string[], skipped: string[], failed: Array<{ path: string, error: string }> }>}
 */
export async function deleteAssetFiles(paths, options = {}) {
  const deleted = [];
  const skipped = [];
  const failed = [];

  if (!Array.isArray(paths) || paths.length === 0) {
    return { deleted, skipped, failed };
  }

  const publicDir =
    typeof options.publicDir === "string"
      ? options.publicDir
      : path.join(process.cwd(), "public");
  const publicDirAbs = path.resolve(publicDir);
  // The directory the URL prefix resolves to on disk. Any unlink target must
  // stay strictly under this — not just under publicDir — otherwise a path
  // like /uploads/slide-content/.. /.. /etc/passwd or
  // /uploads/slide-content/x/../../tmp/y would escape the slide-content tree.
  const assetRootAbs = path.resolve(publicDirAbs, ASSET_PREFIX.slice(1));

  const fsImpl = options.fsImpl ?? (await import("node:fs/promises"));

  for (const p of paths) {
    if (typeof p !== "string" || !p.startsWith(ASSET_PREFIX)) {
      failed.push({
        path: String(p),
        error: `Refused to delete: path does not start with ${ASSET_PREFIX}`,
      });
      continue;
    }
    // Strip leading slash; we treat the URL path as relative to publicDir.
    const abs = path.resolve(publicDirAbs, p.slice(1));
    // Defense in depth: even with the prefix check above, segments like ".."
    // can be normalized away by path.resolve and escape the slide-content
    // tree. Reject any path that does not stay strictly under assetRootAbs.
    const rel = path.relative(assetRootAbs, abs);
    if (rel.startsWith("..") || path.isAbsolute(rel)) {
      failed.push({ path: p, error: "Refused: resolves outside publicDir" });
      continue;
    }
    try {
      await fsImpl.unlink(abs);
      deleted.push(p);
    } catch (err) {
      const code = err && typeof err === "object" ? err.code : undefined;
      if (code === "ENOENT") {
        skipped.push(p);
        continue;
      }
      const message =
        err && typeof err === "object" && "message" in err
          ? `${code ? code + ": " : ""}${err.message}`
          : String(err);
      failed.push({ path: p, error: message });
    }
  }

  return { deleted, skipped, failed };
}
