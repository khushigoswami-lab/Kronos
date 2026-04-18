import {
  ASSET_PREFIX as _ASSET_PREFIX,
  collectAssetPaths as _collectAssetPaths,
  diffAssetPaths as _diffAssetPaths,
  deleteAssetFiles as _deleteAssetFiles,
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
