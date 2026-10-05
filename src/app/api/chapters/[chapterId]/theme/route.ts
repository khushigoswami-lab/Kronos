import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { authorizeChapterAction } from "@/lib/authorization/chapter-action";
import { prisma } from "@/lib/prisma";
import { classifyPublicChapterBrandingAssets } from "@/lib/ppt/public-layout-classifier";
import { z } from "zod";
import {
  chapterThemeBodySchema,
  type ChapterThemeBrand,
  type ChapterThemeLogoEntry,
} from "@/lib/ppt/chapter-theme-schema";

interface RouteParams {
  params: Promise<{ chapterId: string }>;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function autoMigrateLogos(theme: Record<string, any>): ChapterThemeLogoEntry[] {
  if (Array.isArray(theme.logos) && theme.logos.length > 0) {
    return theme.logos as ChapterThemeLogoEntry[];
  }
  const migrated: ChapterThemeLogoEntry[] = [];
  if (theme.logoAssetId) {
    migrated.push({
      assetId: theme.logoAssetId,
      xIn: theme.logoXIn ?? 0.5,
      yIn: theme.logoYIn ?? 6.0,
      widthIn: theme.logoWidthIn ?? 1.5,
      opacity: theme.logoOpacity ?? null,
    });
  }
  if (theme.logo2AssetId) {
    migrated.push({
      assetId: theme.logo2AssetId,
      xIn: theme.logo2XIn ?? 2.5,
      yIn: theme.logo2YIn ?? 6.0,
      widthIn: theme.logo2WidthIn ?? 1.5,
      opacity: theme.logo2Opacity ?? null,
    });
  }
  return migrated;
}

class ThemeAssetNotFoundError extends Error {}

function stringAssetId(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value : null;
}

function assetIdsForTheme(theme: Record<string, unknown>): string[] {
  const ids = new Set<string>();
  for (const field of [
    "logoAssetId",
    "logo2AssetId",
    "headerAssetId",
    "footerAssetId",
    "bgAssetId",
  ]) {
    const id = stringAssetId(theme[field]);
    if (id) ids.add(id);
  }
  for (const logo of autoMigrateLogos(theme)) {
    ids.add(logo.assetId);
  }
  return [...ids];
}

function isSeedAssetId(id: string): boolean {
  return id.startsWith("_seed/");
}

/**
 * Chapter-owned asset ids referenced from the incoming `settings`. Seed ids
 * (`_seed/...`) are bundled assets resolved at generation time, not LayoutAsset rows.
 */
function assetIdsForSettings(settings: ChapterThemeBrand["settings"]): string[] {
  if (!settings) return [];
  const ids = new Set<string>();
  const iconAssetId = settings.pageNumber?.iconAssetId;
  if (iconAssetId && !isSeedAssetId(iconAssetId)) ids.add(iconAssetId);
  for (const id of settings.replaceBackgroundAssetIds) {
    if (!isSeedAssetId(id)) ids.add(id);
  }
  return [...ids];
}

function legacyLogoSync(
  parsed: ChapterThemeBrand,
  current: Record<string, unknown> | null,
): Record<string, unknown> {
  // An explicitly supplied scalar primary wins over logos[0]. If the scalar
  // is omitted, retain the old editor behaviour where a non-empty logos[]
  // updates the legacy scalar fields from its first entry.
  if (parsed.logoAssetId !== undefined && parsed.logoAssetId !== null) {
    if (parsed.logos !== undefined) {
      return {
        logoAssetId: parsed.logoAssetId,
        logoXIn: parsed.logoXIn ?? current?.logoXIn ?? 0.5,
        logoYIn: parsed.logoYIn ?? current?.logoYIn ?? 6.0,
        logoWidthIn: parsed.logoWidthIn ?? current?.logoWidthIn ?? 1.5,
        logoOpacity: parsed.logoOpacity ?? current?.logoOpacity ?? null,
      };
    }
    return {
      logos: [{
        assetId: parsed.logoAssetId,
        xIn: parsed.logoXIn ?? 0.5,
        yIn: parsed.logoYIn ?? 6.0,
        widthIn: parsed.logoWidthIn ?? 1.5,
        opacity: parsed.logoOpacity ?? null,
      }],
    };
  }

  if (parsed.logos && parsed.logos.length > 0) {
    const logo = parsed.logos[0];
    return {
      logoAssetId: logo.assetId,
      logoXIn: logo.xIn,
      logoYIn: logo.yIn,
      logoWidthIn: logo.widthIn,
      logoOpacity: logo.opacity,
    };
  }

  if (parsed.logoAssetId === null && parsed.logos !== undefined) {
    return {
      logoAssetId: null,
      logoXIn: null,
      logoYIn: null,
      logoWidthIn: null,
      logoOpacity: null,
      logos: [],
    };
  }

  return {};
}

function publicLogoAssetId(
  chapterId: string,
  theme: Record<string, unknown>,
  assets: Array<{
    id: string;
    chapterId: string;
    filename: string;
    sha256: string;
    publishingScope: "PRIVATE_PPT" | "PUBLIC_CHAPTER_BRANDING" | "PUBLIC_APPROVED_MEDIA";
  }>,
): string | null {
  const classified = classifyPublicChapterBrandingAssets([
    {
      chapterId,
      logoAssetId: stringAssetId(theme.logoAssetId),
      logos: theme.logos,
    },
  ], assets);
  if (classified.unresolved.length > 0) throw new ThemeAssetNotFoundError();
  return classified.references[0]?.assetId ?? null;
}

// GET /api/chapters/:chapterId/theme
export async function GET(_req: NextRequest, { params }: RouteParams) {
  try {
    const { chapterId } = await params;
    const authorization = await authorizeChapterAction(await auth(), chapterId, "ppt.read");
    if (!authorization.ok) return authorization.response;

    const theme = await prisma.chapterTheme.findUnique({ where: { chapterId } });
    if (!theme) return NextResponse.json({ data: null });

    return NextResponse.json({ data: { ...theme, logos: autoMigrateLogos(theme) } });
  } catch (error) {
    console.error("Error fetching chapter theme:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

// PUT /api/chapters/:chapterId/theme  — upsert (partial or full)
// Every field merges partially except `settings`: when sent it replaces the stored settings
// wholesale (omitted keys fall back to defaults); `null` or omitted leaves them untouched.
export async function PUT(request: NextRequest, { params }: RouteParams) {
  try {
    const { chapterId } = await params;
    const authorization = await authorizeChapterAction(await auth(), chapterId, "ppt.edit");
    if (!authorization.ok) return authorization.response;

    const body = await request.json();
    const { settings, ...rest } = chapterThemeBodySchema.parse(body);
    // GET returns `settings: null` for rows that predate the column; treat null like "omitted" so the
    // stored value is left alone (Prisma's Json? rejects a bare null anyway).
    const parsed: Omit<ChapterThemeBrand, "settings"> & { settings?: NonNullable<ChapterThemeBrand["settings"]> } =
      settings ? { ...rest, settings } : rest;
    const theme = await prisma.$transaction(async (tx) => {
      const current = await tx.chapterTheme.findUnique({ where: { chapterId } });
      const currentRecord = current as unknown as Record<string, unknown> | null;
      const logoSync = legacyLogoSync(parsed, currentRecord);
      const prospective = {
        ...(currentRecord ?? {}),
        ...parsed,
        ...logoSync,
      } as Record<string, unknown>;
      const assetIds = [...new Set([...assetIdsForTheme(prospective), ...assetIdsForSettings(parsed.settings)])];
      const assets = assetIds.length === 0
        ? []
        : await tx.layoutAsset.findMany({
            where: { chapterId, id: { in: assetIds } },
            select: {
              id: true,
              chapterId: true,
              filename: true,
              sha256: true,
              publishingScope: true,
            },
          });
      if (assets.length !== assetIds.length) throw new ThemeAssetNotFoundError();
      const publicAssetId = publicLogoAssetId(chapterId, prospective, assets);

      const saved = await tx.chapterTheme.upsert({
        where: { chapterId },
        create: {
          chapterId,
          ...parsed,
          ...logoSync,
          updatedBy: authorization.actor.userId,
        },
        update: {
          ...parsed,
          ...logoSync,
          updatedBy: authorization.actor.userId,
        },
      });
      if (publicAssetId) {
        await tx.layoutAsset.updateMany({
          where: { id: publicAssetId, chapterId, publishingScope: "PRIVATE_PPT" },
          data: { publishingScope: "PUBLIC_CHAPTER_BRANDING" },
        });
      }
      return saved;
    });

    return NextResponse.json({ data: { ...theme, logos: autoMigrateLogos(theme) } });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: "Validation error", details: error.flatten() }, { status: 400 });
    }
    if (error instanceof ThemeAssetNotFoundError) {
      return NextResponse.json({ error: "Theme asset not found" }, { status: 404 });
    }
    console.error("Error updating chapter theme:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
