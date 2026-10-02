import { prisma } from "@/lib/prisma";

/** Static LT19 / Kronos chapter mark — not for other chapters. */
export const KRONOS_LT19_LOGO_PATH = "/images/chapter-logo.png";

/** Bundled LT19 mark — only the production Kronos chapter slug (not staging clones). */
export function isKronosLt19LogoChapter(slug?: string | null): boolean {
  const s = slug?.trim().toLowerCase();
  return s === "kronos" || s === "kronos1";
}

/** @deprecated Use isKronosLt19LogoChapter — reference flag does not grant LT19 on public UI. */
export function isKronosReferenceChapter(
  slug?: string | null,
  _isReferenceChapter?: boolean | null,
): boolean {
  return isKronosLt19LogoChapter(slug);
}

export function layoutAssetPublicUrl(chapterId: string, filename: string): string {
  return `/uploads/layouts/${chapterId}/${filename}`;
}

/** Current Kronos leadership mark on member profile pages. */
export async function resolveChapterProfileLogoUrl(chapter: {
  id: string;
  slug: string;
  isReferenceChapter?: boolean;
}): Promise<string | null> {
  const slug = chapter.slug.trim().toLowerCase();
  if (["kronos", "test-kronos"].includes(slug)) {
    return "/images/kronos-lt20.jpeg";
  }
  return resolveConfiguredChapterLogoUrl(chapter.id);
}

/** Public scoreboard / PIN UI logo: Kronos LT19 asset only on reference chapter. */
export async function resolveChapterPublicLogoUrl(chapter: {
  id: string;
  slug: string;
  isReferenceChapter?: boolean;
}): Promise<string | null> {
  if (isKronosLt19LogoChapter(chapter.slug) || chapter.isReferenceChapter) {
    return KRONOS_LT19_LOGO_PATH;
  }

  return resolveConfiguredChapterLogoUrl(chapter.id);
}

async function resolveConfiguredChapterLogoUrl(chapterId: string): Promise<string | null> {
  const theme = await prisma.chapterTheme.findUnique({
    where: { chapterId },
    select: { logoAssetId: true, logos: true },
  });

  let assetId: string | null = theme?.logoAssetId ?? null;
  if (!assetId && theme?.logos && Array.isArray(theme.logos)) {
    const first = theme.logos[0] as { assetId?: string } | undefined;
    assetId = first?.assetId ?? null;
  }

  if (!assetId) return null;

  const asset = await prisma.layoutAsset.findFirst({
    where: { id: assetId, chapterId },
    select: { chapterId: true, filename: true },
  });

  if (!asset) return null;
  return layoutAssetPublicUrl(asset.chapterId, asset.filename);
}
