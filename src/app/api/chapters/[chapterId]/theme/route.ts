import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { authorizeChapterAction } from "@/lib/authorization/chapter-action";
import { prisma } from "@/lib/prisma";
import { chapterThemeBodySchema, type ChapterThemeBrand } from "@/lib/ppt/chapter-theme-schema";
import {
  assertLayoutOverrideTargets,
  assertThemeAssetsOwned,
  autoMigrateLogos,
  legacyLogoSync,
  promotePublicLogo,
  syncActivePresetBrand,
} from "@/lib/ppt/theme-presets";
import { themeErrorResponse } from "@/lib/ppt/theme-presets-http";

interface RouteParams {
  params: Promise<{ chapterId: string }>;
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
      const publicAssetId = await assertThemeAssetsOwned(tx, chapterId, prospective, parsed.settings);
      await assertLayoutOverrideTargets(tx, chapterId, parsed.settings);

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
      await promotePublicLogo(tx, chapterId, publicAssetId);
      // Write-through: the active named preset always mirrors the materialised row.
      await syncActivePresetBrand(tx, chapterId, saved as unknown as Record<string, unknown>, authorization.actor.userId);
      return saved;
    });

    return NextResponse.json({ data: { ...theme, logos: autoMigrateLogos(theme) } });
  } catch (error) {
    const mapped = themeErrorResponse(error);
    if (mapped) return mapped;
    console.error("Error updating chapter theme:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
