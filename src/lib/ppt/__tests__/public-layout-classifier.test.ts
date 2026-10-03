import { describe, expect, it } from "vitest";
import { classifyPublicChapterBrandingAssets } from "../public-layout-classifier";

describe("public layout asset classifier", () => {
  it("matches the public-logo resolver: logoAssetId wins, otherwise only the first logos entry is public", () => {
    const report = classifyPublicChapterBrandingAssets(
      [
        { chapterId: "chapter-a", logoAssetId: "asset-a", logos: [{ assetId: "ignored" }] },
        { chapterId: "chapter-b", logoAssetId: null, logos: [{ assetId: "asset-b" }, { assetId: "asset-c" }] },
      ],
      [
        { id: "asset-a", chapterId: "chapter-a", filename: "a.png", sha256: "a".repeat(64), publishingScope: "PRIVATE_PPT" },
        { id: "asset-b", chapterId: "chapter-b", filename: "b.png", sha256: "b".repeat(64), publishingScope: "PUBLIC_CHAPTER_BRANDING" },
      ],
    );

    expect(report.references).toEqual([
      expect.objectContaining({ chapterId: "chapter-a", assetId: "asset-a", source: "ChapterTheme.logoAssetId", action: "mark-public" }),
      expect.objectContaining({ chapterId: "chapter-b", assetId: "asset-b", source: "ChapterTheme.logos[0]", action: "already-public" }),
    ]);
    expect(report.unresolved).toEqual([]);
  });

  it("reports a foreign or missing configured reference without selecting it for publication", () => {
    const report = classifyPublicChapterBrandingAssets(
      [{ chapterId: "chapter-a", logoAssetId: "asset-b", logos: null }],
      [{ id: "asset-b", chapterId: "chapter-b", filename: "b.png", sha256: "b".repeat(64), publishingScope: "PRIVATE_PPT" }],
    );

    expect(report.references).toEqual([]);
    expect(report.unresolved).toEqual([
      expect.objectContaining({ chapterId: "chapter-a", assetId: "asset-b", reason: "missing-or-foreign-layout-asset" }),
    ]);
  });
});
