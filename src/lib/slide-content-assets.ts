import {
  ASSET_PREFIX as _ASSET_PREFIX,
  collectAssetPaths as _collectAssetPaths,
  diffAssetPaths as _diffAssetPaths,
  deleteAssetFiles as _deleteAssetFiles,
  rewriteAssetPaths as _rewriteAssetPaths,
  filterUnreferencedPaths as _filterUnreferencedPaths,
  planSlideAssetCopy as _planSlideAssetCopy,
} from "./slide-content-assets.mjs";

export const ASSET_PREFIX: string = _ASSET_PREFIX;

export function collectAssetPaths(value: unknown): string[] {
  return _collectAssetPaths(value) as string[];
}

export function diffAssetPaths(
  oldConfig: unknown,
  newConfig: unknown
): string[] {
  return _diffAssetPaths(oldConfig, newConfig) as string[];
}

export interface DeleteAssetFilesResult {
  deleted: string[];
  skipped: string[];
  failed: Array<{ path: string; error: string }>;
}

export interface DeleteAssetFilesOptions {
  publicDir?: string;
  fsImpl?: { unlink: (p: string) => Promise<void> };
}

export function deleteAssetFiles(
  paths: string[],
  options?: DeleteAssetFilesOptions
): Promise<DeleteAssetFilesResult> {
  return _deleteAssetFiles(paths, options) as Promise<DeleteAssetFilesResult>;
}

export function rewriteAssetPaths(
  value: unknown,
  mapping: Record<string, string>
): unknown {
  return _rewriteAssetPaths(value, mapping);
}

export function filterUnreferencedPaths(
  paths: string[],
  otherConfigs: unknown[]
): string[] {
  return _filterUnreferencedPaths(paths, otherConfigs) as string[];
}

export interface SlideAssetCopyPlan {
  copies: Array<{ from: string; to: string }>;
  pathMapping: Record<string, string>;
}

/**
 * @param srcSlideDir source slide UUID (SlideDefinition.id), NOT slideKey.
 *   This must match the directory segment used by the upload route — see the
 *   JSDoc on the underlying .mjs implementation for the full story.
 * @param dstSlideDir destination slide UUID (SlideDefinition.id), NOT slideKey.
 */
export function planSlideAssetCopy(
  srcConfig: unknown,
  chapterId: string,
  srcSlideDir: string,
  dstSlideDir: string,
  options?: { uuid?: () => string }
): SlideAssetCopyPlan {
  return _planSlideAssetCopy(
    srcConfig,
    chapterId,
    srcSlideDir,
    dstSlideDir,
    options
  ) as SlideAssetCopyPlan;
}
