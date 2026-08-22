"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";

// ============================================================================
// Chapter assets context — single fetch on editor mount, then in-memory.
//
// Resolves a non-seed assetId (a real LayoutAsset.id) to its served URL so
// Konva + SVG previews can load it. Seed assets (`_seed/...`) bypass this
// and are handled by seed-assets.ts directly.
// ============================================================================

export type ChapterAsset = {
  id: string;
  filename: string;
  originalName: string;
  mimeType: string;
  width: number;
  height: number;
  sizeBytes: number;
  sha256: string;
  tags: string[];
  createdAt: string;
  url: string;
};

type AssetsContextValue = {
  assets: ChapterAsset[];
  loading: boolean;
  error: string | null;
  /** Look up a URL by assetId. Returns null if asset isn't loaded yet. */
  urlOf: (assetId: string) => string | null;
  /** Refresh the list (call after a successful upload). */
  refresh: () => Promise<void>;
  /** Insert a new asset record into the cache without a re-fetch. */
  upsert: (asset: ChapterAsset) => void;
  /** Delete an asset by ID from server and local cache. */
  deleteAsset: (assetId: string) => Promise<boolean>;
  /** Remove an asset from local cache. */
  remove: (assetId: string) => void;
};

const AssetsContext = createContext<AssetsContextValue | null>(null);

export function ChapterAssetsProvider({
  chapterId,
  children,
}: {
  chapterId?: string | null;
  children: React.ReactNode;
}) {
  const [assets, setAssets] = useState<ChapterAsset[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = chapterId ? `?chapterId=${encodeURIComponent(chapterId)}` : "";
      const res = await fetch(`/api/uploads/layout-asset${qs}`, { credentials: "include" });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as { assets: ChapterAsset[] };
      setAssets(data.assets);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }, [chapterId]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const upsert = useCallback((asset: ChapterAsset) => {
    setAssets((prev) => {
      const existing = prev.findIndex((a) => a.id === asset.id);
      if (existing >= 0) {
        const next = prev.slice();
        next[existing] = asset;
        return next;
      }
      return [asset, ...prev];
    });
  }, []);

  const remove = useCallback((assetId: string) => {
    setAssets((prev) => prev.filter((a) => a.id !== assetId));
  }, []);

  const deleteAsset = useCallback(
    async (assetId: string) => {
      try {
        const qs = chapterId
          ? `?id=${encodeURIComponent(assetId)}&chapterId=${encodeURIComponent(chapterId)}`
          : `?id=${encodeURIComponent(assetId)}`;
        const res = await fetch(`/api/uploads/layout-asset${qs}`, {
          method: "DELETE",
          credentials: "include",
        });
        if (!res.ok) {
          const body = await res.json().catch(() => ({}));
          throw new Error(body.error || "Failed to delete image");
        }
        remove(assetId);
        return true;
      } catch (e) {
        console.error("Failed to delete asset:", e);
        throw e;
      }
    },
    [chapterId, remove],
  );

  const urlOf = useCallback(
    (assetId: string) => {
      if (!assetId) return null;
      if (
        assetId.startsWith("/") ||
        assetId.startsWith("http://") ||
        assetId.startsWith("https://") ||
        assetId.startsWith("data:")
      ) {
        return assetId;
      }
      const a = assets.find(
        (x) =>
          x.id === assetId ||
          x.filename === assetId ||
          x.originalName === assetId ||
          x.url === assetId ||
          (x.filename && assetId.includes(x.filename)) ||
          (x.id && assetId.includes(x.id)) ||
          (x.url && x.url.includes(assetId))
      );
      return a ? a.url : null;
    },
    [assets],
  );

  const value = useMemo<AssetsContextValue>(
    () => ({ assets, loading, error, urlOf, refresh, upsert, deleteAsset, remove }),
    [assets, loading, error, urlOf, refresh, upsert, deleteAsset, remove],
  );

  return <AssetsContext.Provider value={value}>{children}</AssetsContext.Provider>;
}

export function useChapterAssets(): AssetsContextValue {
  const ctx = useContext(AssetsContext);
  if (!ctx) {
    // Allow rendering outside the provider — components fall back to no-op.
    return {
      assets: [],
      loading: false,
      error: null,
      urlOf: () => null,
      refresh: async () => {},
      upsert: () => {},
      deleteAsset: async () => false,
      remove: () => {},
    };
  }
  return ctx;
}
