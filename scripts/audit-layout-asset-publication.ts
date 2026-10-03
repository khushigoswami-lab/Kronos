/**
 * Read-only publication manifest for B12. Run only in the target deployment
 * environment after migration/schema review, then have the release owner
 * inspect and approve the JSON before any scope backfill or static rewrite.
 */
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { PrismaClient } from "@prisma/client";
import { classifyPublicChapterBrandingAssets } from "../src/lib/ppt/public-layout-classifier";
import { resolvePublicLayoutAssetPath } from "../src/lib/ppt/public-layout-assets";

const prisma = new PrismaClient();

async function main() {
  const themes = await prisma.chapterTheme.findMany({
    select: { chapterId: true, logoAssetId: true, logos: true },
    orderBy: { chapterId: "asc" },
  });
  const candidateIds = [...new Set(themes.flatMap((theme) => {
    const primary = theme.logoAssetId?.trim();
    if (primary) return [primary];
    if (!Array.isArray(theme.logos)) return [];
    const first = theme.logos[0];
    if (!first || typeof first !== "object" || Array.isArray(first)) return [];
    const assetId = (first as Record<string, unknown>).assetId;
    return typeof assetId === "string" && assetId.trim() ? [assetId] : [];
  }))];
  const assets = candidateIds.length === 0 ? [] : await prisma.layoutAsset.findMany({
    where: { id: { in: candidateIds } },
    select: { id: true, chapterId: true, filename: true, sha256: true, publishingScope: true },
    orderBy: { id: "asc" },
  });
  const classification = classifyPublicChapterBrandingAssets(themes, assets);
  const readback = classification.references.map((reference) => {
    const legacyPublicPath = resolvePublicLayoutAssetPath(reference.chapterId, reference.filename);
    const exists = existsSync(legacyPublicPath);
    const actualSha256 = exists
      ? createHash("sha256").update(readFileSync(legacyPublicPath)).digest("hex")
      : null;
    return {
      chapterId: reference.chapterId,
      assetId: reference.assetId,
      filename: reference.filename,
      legacyUrl: `/uploads/layouts/${reference.chapterId}/${reference.filename}`,
      legacyPublicPath,
      expectedSha256: reference.sha256,
      actualSha256,
      hashMatches: actualSha256 === reference.sha256,
      exists,
      source: reference.source,
      action: reference.action,
    };
  });
  process.stdout.write(`${JSON.stringify({
    dryRun: true,
    policy: "LayoutAsset publishing scope is server-owned; client tags/body never choose public scope.",
    publicBrandingReadback: readback,
    unresolved: classification.unresolved,
    readyForBackfill: readback.every((row) => row.exists && row.hashMatches) && classification.unresolved.length === 0,
  }, null, 2)}\n`);
}

main()
  .catch((error) => {
    console.error("[audit-layout-asset-publication] failed", error);
    process.exitCode = 1;
  })
  .finally(async () => prisma.$disconnect());
