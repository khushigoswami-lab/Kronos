export type PublicLayoutThemeReference = {
  chapterId: string;
  logoAssetId: string | null;
  logos: unknown;
};

export type ClassifiedLayoutAsset = {
  id: string;
  chapterId: string;
  filename: string;
  sha256: string;
  publishingScope: "PRIVATE_PPT" | "PUBLIC_CHAPTER_BRANDING" | "PUBLIC_APPROVED_MEDIA";
};

export type PublicLayoutClassification = {
  references: Array<{
    chapterId: string;
    assetId: string;
    filename: string;
    sha256: string;
    source: "ChapterTheme.logoAssetId" | "ChapterTheme.logos[0]";
    action: "mark-public" | "already-public";
  }>;
  unresolved: Array<{
    chapterId: string;
    assetId: string;
    source: "ChapterTheme.logoAssetId" | "ChapterTheme.logos[0]";
    reason: "missing-or-foreign-layout-asset";
  }>;
};

function firstLogoAssetId(logos: unknown): string | null {
  if (!Array.isArray(logos)) return null;
  const first = logos[0];
  if (!first || typeof first !== "object" || Array.isArray(first)) return null;
  const assetId = (first as Record<string, unknown>).assetId;
  return typeof assetId === "string" && assetId.trim() ? assetId : null;
}

/**
 * Mirrors resolveConfiguredChapterLogoUrl exactly. It deliberately does not
 * infer public scope from client tags, filename patterns, or every Theme asset.
 */
export function classifyPublicChapterBrandingAssets(
  themes: PublicLayoutThemeReference[],
  assets: ClassifiedLayoutAsset[],
): PublicLayoutClassification {
  const byId = new Map(assets.map((asset) => [asset.id, asset]));
  const references: PublicLayoutClassification["references"] = [];
  const unresolved: PublicLayoutClassification["unresolved"] = [];

  for (const theme of themes) {
    const fromPrimary = theme.logoAssetId?.trim() || null;
    const assetId = fromPrimary ?? firstLogoAssetId(theme.logos);
    if (!assetId) continue;
    const source = fromPrimary ? "ChapterTheme.logoAssetId" as const : "ChapterTheme.logos[0]" as const;
    const asset = byId.get(assetId);
    if (!asset || asset.chapterId !== theme.chapterId) {
      unresolved.push({
        chapterId: theme.chapterId,
        assetId,
        source,
        reason: "missing-or-foreign-layout-asset",
      });
      continue;
    }
    references.push({
      chapterId: theme.chapterId,
      assetId: asset.id,
      filename: asset.filename,
      sha256: asset.sha256,
      source,
      action: asset.publishingScope === "PRIVATE_PPT" ? "mark-public" : "already-public",
    });
  }
  return { references, unresolved };
}
