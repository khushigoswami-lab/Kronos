import { prisma } from "@/lib/prisma";

/** Static LT19 / Kronos chapter mark — not for other chapters. */
export const KRONOS_LT19_LOGO_PATH = "/images/chapter-logo.png";

export function isKronosReferenceChapter(
  slug?: string | null,
  isReferenceChapter?: boolean | null,
): boolean {
  if (isReferenceChapter) return true;
  const normalized = slug?.trim().toLowerCase();
  return normalized === "kronos" || normalized === "test-kronos";
}

export function layoutAssetPublicUrl(chapterId: string, filename: string): string {
  return `/uploads/layouts/${chapterId}/${filename}`;
}

/** Public scoreboard / PIN UI logo: Kronos LT19 asset only on reference chapter. */
export async function resolveChapterPublicLogoUrl(chapter: {
  id: string;
  slug: string;
  isReferenceChapter: boolean;
}): Promise<string | null> {
  if (isKronosReferenceChapter(chapter.slug, chapter.isReferenceChapter)) {
    return KRONOS_LT19_LOGO_PATH;
  }

  const theme = await prisma.chapterTheme.findUnique({
    where: { chapterId: chapter.id },
    select: { logoAssetId: true, logos: true },
  });

  let assetId: string | null = theme?.logoAssetId ?? null;
  if (!assetId && theme?.logos && Array.isArray(theme.logos)) {
    const first = theme.logos[0] as { assetId?: string } | undefined;
    assetId = first?.assetId ?? null;
  }

  if (!assetId) return null;

  const asset = await prisma.layoutAsset.findFirst({
    where: { id: assetId, chapterId: chapter.id },
    select: { chapterId: true, filename: true },
  });

  if (!asset) return null;
  return layoutAssetPublicUrl(asset.chapterId, asset.filename);
}
