"use client";

import { useEffect, useState } from "react";
import { useChapterAssets } from "./assets-context";

// ============================================================================
// Seed assets — built-in image assets that ship with the editor (extracted
// from kronos_theme.pptx layout 11 + theme_background.jpeg). These are NOT
// per-chapter LayoutAssets; they're built-in defaults that every chapter
// inherits via factory layouts. Admins can override with their own uploads
// via the asset library (A2.5+).
//
// Image element / background `assetId` strings starting with "_seed/" resolve
// to URLs under /static/seed-assets/. Other assetIds resolve to per-chapter
// LayoutAsset URLs (Phase A2.6+).
// ============================================================================

export const SEED_ASSET_PREFIX = "_seed/";

export const SEED_ASSETS = {
  background: `${SEED_ASSET_PREFIX}kronos-bg`,
  header: `${SEED_ASSET_PREFIX}kronos-header`,
  footer: `${SEED_ASSET_PREFIX}kronos-footer`,
  logo: `${SEED_ASSET_PREFIX}bni-logo`,
} as const;

const SEED_FILENAMES: Record<string, string> = {
  "kronos-bg": "kronos-bg.jpeg",
  "kronos-header": "kronos-header.png",
  "kronos-footer": "kronos-footer.png",
  "bni-logo": "bni-logo.png",
};

/**
 * Resolve an `assetId` string to a URL the browser/Konva can load.
 * Returns null when the assetId can't be resolved (unknown seed key, or a
 * per-chapter LayoutAsset whose data hasn't been fetched yet).
 */
export function resolveAssetUrl(assetId: string): string | null {
  if (assetId.startsWith(SEED_ASSET_PREFIX)) {
    const id = assetId.slice(SEED_ASSET_PREFIX.length);
    const filename = SEED_FILENAMES[id];
    if (!filename) return null;
    return `/static/seed-assets/${filename}`;
  }
  // Per-chapter LayoutAsset resolution lands with the asset library API.
  return null;
}

/**
 * Hook: load an image by URL into an HTMLImageElement so Konva can render it.
 * Returns null while loading or if URL is null. Cached at the browser level
 * via standard image cache (subsequent renders are instant).
 */
export function useUrlImage(url: string | null): HTMLImageElement | null {
  const [img, setImg] = useState<HTMLImageElement | null>(null);

  useEffect(() => {
    if (!url) {
      setImg(null);
      return;
    }
    let canceled = false;
    const next = new window.Image();
    next.onload = () => {
      if (!canceled) {
        if (next.naturalWidth === 0 || next.width === 0) {
          next.width = 300;
          next.height = 300;
        }
        setImg(next);
      }
    };
    next.onerror = () => {
      if (!canceled) setImg(null);
    };
    next.src = url;
    return () => {
      canceled = true;
    };
  }, [url]);

  return img;
}

/**
 * Resolve any assetId to a URL: seed assets via the static prefix,
 * per-chapter LayoutAsset IDs via the chapter assets context.
 */
export function useResolvedAssetUrl(assetId: string | null): string | null {
  const { urlOf, assets } = useChapterAssets();
  if (!assetId) return null;
  if (assetId.startsWith(SEED_ASSET_PREFIX)) return resolveAssetUrl(assetId);
  if (
    assetId.startsWith("/") ||
    assetId.startsWith("http://") ||
    assetId.startsWith("https://") ||
    assetId.startsWith("data:")
  ) {
    return assetId;
  }
  const url = urlOf(assetId);
  if (url) return url;
  const match = assets?.find(
    (a) =>
      a.id === assetId ||
      a.filename === assetId ||
      a.originalName === assetId ||
      a.url === assetId ||
      (a.filename && assetId.includes(a.filename)) ||
      (a.id && assetId.includes(a.id)) ||
      (a.url && a.url.includes(assetId))
  );
  if (match) return match.url;
  return null;
}

/** Convenience: load an image directly from an `assetId`. */
export function useAssetImage(assetId: string | null): HTMLImageElement | null {
  const url = useResolvedAssetUrl(assetId);
  return useUrlImage(url);
}
