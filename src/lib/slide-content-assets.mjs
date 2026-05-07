// Pure logic for tracking and deleting slide-content asset files.
// Only deleteAssetFiles touches the filesystem (and uses an injectable fsImpl
// for testability). Asset paths must always start with /uploads/slide-content/
// — defense in depth so a bug in collectAssetPaths can never trigger an
// arbitrary-file delete.

import path from "node:path";
import { randomUUID } from "node:crypto";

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

/**
 * Recursively walk a JSON-shaped value and return a deep copy with every
 * matching string replaced according to `mapping`. Strings that do not
 * appear in `mapping` (including non-asset strings) are left untouched.
 *
 * Used by the clone API to rewrite a cloned slide's config so its asset
 * paths point at the clone's own slide directory rather than at the
 * source's directory.
 *
 * @param {unknown} value
 * @param {Record<string, string>} mapping  oldPath → newPath
 * @returns {unknown}
 */
export function rewriteAssetPaths(value, mapping) {
  if (value === null || value === undefined) return value;
  if (typeof value === "string") {
    const remap = mapping[value];
    return typeof remap === "string" ? remap : value;
  }
  if (Array.isArray(value)) {
    return value.map((item) => rewriteAssetPaths(item, mapping));
  }
  if (typeof value === "object") {
    const out = {};
    for (const k of Object.keys(value)) {
      out[k] = rewriteAssetPaths(value[k], mapping);
    }
    return out;
  }
  return value;
}

/**
 * Filter out asset paths that are still referenced by ANY of the configs in
 * `otherConfigs`. Used as defense-in-depth in PUT/DELETE so we never unlink
 * a file a sibling SlideDefinition (e.g. an old-style clone created before
 * Fix B that still shares the source's asset directory) is using.
 *
 * @param {string[]} paths
 * @param {Array<unknown>} otherConfigs
 * @returns {string[]}
 */
export function filterUnreferencedPaths(paths, otherConfigs) {
  if (!Array.isArray(paths) || paths.length === 0) return [];
  const referenced = new Set();
  for (const cfg of otherConfigs) {
    if (cfg === null || cfg === undefined) continue;
    for (const p of collectAssetPaths(cfg)) referenced.add(p);
  }
  return paths.filter((p) => !referenced.has(p));
}

/**
 * Plan a per-asset copy from a source slide's directory to the destination
 * slide's directory. Returns:
 *   • copies[]:   { from, to } string pairs for fs.copyFile
 *   • pathMapping: { oldPath: newPath } map ready for rewriteAssetPaths()
 *
 * Only paths that live under `/uploads/slide-content/<chapterId>/<srcSlideDir>/`
 * are planned. Paths under another slide's directory (e.g. a clone-of-a-clone
 * referencing a third slide's assets) are left alone — we won't move someone
 * else's files. New filenames preserve the original extension and use a fresh
 * UUID so they never collide with existing files in the destination dir.
 *
 * Repeated paths are de-duplicated: each unique source path produces exactly
 * one copy entry, but every reference to it gets the same new path in the
 * mapping.
 *
 * IMPORTANT: `srcSlideDir` and `dstSlideDir` are the directory segments used
 * by the upload route — i.e. SlideDefinition.id (the UUID primary key), NOT
 * SlideDefinition.slideKey. See
 * src/app/api/chapters/[chapterId]/slide-content/[slideId]/upload/route.ts
 * which calls `path.join("uploads", "slide-content", chapterId, slideId)`
 * with `slideId` resolved from the dynamic [slideId] route param — that's the
 * UUID. Round 10 / M30 fixed a bug where the clone API passed `src.slideKey`
 * here, causing the prefix match to silently fail (copies = [], no files
 * actually copied). See tests/unit/slide-asset-clone-plan.test.mjs's
 * "matches paths keyed by SlideDefinition.id (UUID)" regression test.
 *
 * @param {unknown} srcConfig
 * @param {string} chapterId
 * @param {string} srcSlideDir  source slide UUID (SlideDefinition.id), not slideKey
 * @param {string} dstSlideDir  destination slide UUID (SlideDefinition.id), not slideKey
 * @param {{ uuid?: () => string }} [options]  optional UUID fn for tests
 * @returns {{ copies: Array<{from: string; to: string}>, pathMapping: Record<string, string> }}
 */
export function planSlideAssetCopy(
  srcConfig,
  chapterId,
  srcSlideDir,
  dstSlideDir,
  options = {}
) {
  const uuid = options.uuid ?? randomUUID;
  const srcDir = `${ASSET_PREFIX}${chapterId}/${srcSlideDir}/`;
  const dstDir = `${ASSET_PREFIX}${chapterId}/${dstSlideDir}/`;
  const all = collectAssetPaths(srcConfig);

  /** @type {Array<{from: string; to: string}>} */
  const copies = [];
  /** @type {Record<string, string>} */
  const pathMapping = {};
  const seen = new Set();

  for (const p of all) {
    if (!p.startsWith(srcDir)) continue;
    if (seen.has(p)) continue;
    seen.add(p);
    const filename = p.slice(srcDir.length);
    // Preserve extension; everything before the last dot is replaced with a
    // fresh UUID so there's no chance of colliding with an existing file
    // in the destination directory.
    const dot = filename.lastIndexOf(".");
    const ext = dot >= 0 ? filename.slice(dot) : "";
    const to = `${dstDir}${uuid()}${ext}`;
    copies.push({ from: p, to });
    pathMapping[p] = to;
  }

  return { copies, pathMapping };
}
