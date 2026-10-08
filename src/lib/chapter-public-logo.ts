import { prisma } from "@/lib/prisma";

/**
 * Static current (LT20) Kronos chapter mark for public pages — not for other chapters.
 * Same asset as the member profile form. Interim fix: a theme-driven logo replaces this later.
 */
export const KRONOS_PUBLIC_LOGO_PATH = "/images/kronos-lt20.jpeg";

/** Bundled Kronos mark on public pages — Kronos chapter slugs only (incl. the test-kronos clone). */
export function isKronosPublicLogoChapter(slug?: string | null): boolean {
  const s = slug?.trim().toLowerCase();
  return s === "kronos" || s === "kronos1" || s === "test-kronos";
}

/** @deprecated Use isKronosPublicLogoChapter — reference flag does not grant the Kronos mark on public UI. */
export function isKronosReferenceChapter(
  slug?: string | null,
  _isReferenceChapter?: boolean | null,
): boolean {
  return isKronosPublicLogoChapter(slug);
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
    return KRONOS_PUBLIC_LOGO_PATH;
  }
  return resolveConfiguredChapterLogoUrl(chapter.id);
}

/** Public scoreboard / PIN UI logo: Kronos LT20 asset for Kronos slugs and the reference chapter. */
export async function resolveChapterPublicLogoUrl(chapter: {
  id: string;
  slug: string;
  isReferenceChapter?: boolean;
}): Promise<string | null> {
  if (isKronosPublicLogoChapter(chapter.slug) || chapter.isReferenceChapter) {
    return KRONOS_PUBLIC_LOGO_PATH;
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
