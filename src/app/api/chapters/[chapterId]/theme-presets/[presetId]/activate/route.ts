import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { authorizeChapterAction } from "@/lib/authorization/chapter-action";
import { prisma } from "@/lib/prisma";
import { parseStoredBrand, toPresetDetail, writeActiveTheme } from "@/lib/ppt/theme-presets";
import { ThemePresetNotFoundError, themeErrorResponse } from "@/lib/ppt/theme-presets-http";

interface RouteParams {
  params: Promise<{ chapterId: string; presetId: string }>;
}

// POST /api/chapters/:chapterId/theme-presets/:presetId/activate
// One transaction: deactivate the chapter's presets, activate this one, materialise its brand
// into the ChapterTheme row (same write path as PUT /theme, incl. logo promotion).
export async function POST(_req: NextRequest, { params }: RouteParams) {
  try {
    const { chapterId, presetId } = await params;
    const authorization = await authorizeChapterAction(await auth(), chapterId, "ppt.edit");
    if (!authorization.ok) return authorization.response;

    const activated = await prisma.$transaction(async (tx) => {
      const preset = await tx.chapterThemePreset.findFirst({ where: { id: presetId, chapterId } });
      if (!preset) throw new ThemePresetNotFoundError();

      // The partial unique index allows one active preset per chapter, so the old one is cleared first.
      await tx.chapterThemePreset.updateMany({ where: { chapterId, isActive: true }, data: { isActive: false } });
      const saved = await tx.chapterThemePreset.update({
        where: { id: preset.id },
        data: { isActive: true, updatedBy: authorization.actor.userId },
      });
      await writeActiveTheme(tx, chapterId, parseStoredBrand(preset.brand), authorization.actor.userId);
      return saved;
    });

    return NextResponse.json({ data: toPresetDetail(activated) });
  } catch (error) {
    const mapped = themeErrorResponse(error);
    if (mapped) return mapped;
    console.error("Error activating theme preset:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
