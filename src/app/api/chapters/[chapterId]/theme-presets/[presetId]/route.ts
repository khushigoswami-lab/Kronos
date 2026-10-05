import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { authorizeChapterAction } from "@/lib/authorization/chapter-action";
import { prisma } from "@/lib/prisma";
import type { Prisma } from "@prisma/client";
import { chapterThemeBodySchema } from "@/lib/ppt/chapter-theme-schema";
import { defaultThemeSettings } from "@/lib/ppt/chapter-theme-settings";
import {
  assertLayoutOverrideTargets,
  assertThemeAssetsOwned,
  brandToThemeData,
  parseStoredBrand,
  toPresetDetail,
  writeActiveTheme,
} from "@/lib/ppt/theme-presets";
import {
  ThemePresetConflictError,
  ThemePresetNotFoundError,
  themeErrorResponse,
} from "@/lib/ppt/theme-presets-http";

interface RouteParams {
  params: Promise<{ chapterId: string; presetId: string }>;
}

const patchBodySchema = z.object({
  name: z.string().trim().min(1).max(60).optional(),
  brand: chapterThemeBodySchema.optional(),
  expectedUpdatedAt: z.string().min(1),
});

async function findPreset(tx: Pick<typeof prisma, "chapterThemePreset">, chapterId: string, presetId: string) {
  const preset = await tx.chapterThemePreset.findFirst({ where: { id: presetId, chapterId } });
  if (!preset) throw new ThemePresetNotFoundError();
  return preset;
}

// GET /api/chapters/:chapterId/theme-presets/:presetId
export async function GET(_req: NextRequest, { params }: RouteParams) {
  try {
    const { chapterId, presetId } = await params;
    const authorization = await authorizeChapterAction(await auth(), chapterId, "ppt.read");
    if (!authorization.ok) return authorization.response;

    return NextResponse.json({ data: toPresetDetail(await findPreset(prisma, chapterId, presetId)) });
  } catch (error) {
    const mapped = themeErrorResponse(error);
    if (mapped) return mapped;
    console.error("Error fetching theme preset:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

// PATCH /api/chapters/:chapterId/theme-presets/:presetId — rename and/or replace the brand.
// A brand whose `settings` is omitted/null keeps the stored settings (same rule as PUT /theme).
// When the preset is active the brand is also materialised into the ChapterTheme row.
export async function PATCH(request: NextRequest, { params }: RouteParams) {
  try {
    const { chapterId, presetId } = await params;
    const authorization = await authorizeChapterAction(await auth(), chapterId, "ppt.edit");
    if (!authorization.ok) return authorization.response;

    const body = patchBodySchema.parse(await request.json());

    const updated = await prisma.$transaction(async (tx) => {
      const preset = await findPreset(tx, chapterId, presetId);
      if (preset.updatedAt.toISOString() !== body.expectedUpdatedAt) {
        throw new ThemePresetConflictError("Theme preset was changed by someone else; reload and try again");
      }

      const data: Prisma.ChapterThemePresetUpdateInput = { updatedBy: authorization.actor.userId };
      if (body.name !== undefined && body.name !== preset.name) {
        const clash = await tx.chapterThemePreset.findFirst({ where: { chapterId, name: body.name }, select: { id: true } });
        if (clash) throw new ThemePresetConflictError("A theme preset with this name already exists");
        data.name = body.name;
      }

      let brand;
      if (body.brand) {
        const stored = parseStoredBrand(preset.brand);
        brand = { ...body.brand, settings: body.brand.settings ?? stored.settings ?? defaultThemeSettings() };
        await assertThemeAssetsOwned(tx, chapterId, brandToThemeData(brand), brand.settings);
        await assertLayoutOverrideTargets(tx, chapterId, brand.settings);
        data.brand = brand as unknown as Prisma.InputJsonValue;
      }

      const saved = await tx.chapterThemePreset.update({ where: { id: preset.id }, data });
      if (brand && preset.isActive) {
        await writeActiveTheme(tx, chapterId, brand, authorization.actor.userId);
      }
      return saved;
    });

    return NextResponse.json({ data: toPresetDetail(updated) });
  } catch (error) {
    const mapped = themeErrorResponse(error);
    if (mapped) return mapped;
    console.error("Error updating theme preset:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

// DELETE /api/chapters/:chapterId/theme-presets/:presetId — the active preset cannot be deleted
export async function DELETE(_req: NextRequest, { params }: RouteParams) {
  try {
    const { chapterId, presetId } = await params;
    const authorization = await authorizeChapterAction(await auth(), chapterId, "ppt.edit");
    if (!authorization.ok) return authorization.response;

    await prisma.$transaction(async (tx) => {
      const preset = await findPreset(tx, chapterId, presetId);
      if (preset.isActive) {
        throw new ThemePresetConflictError("The active theme preset cannot be deleted; activate another preset first");
      }
      await tx.chapterThemePreset.delete({ where: { id: preset.id } });
    });

    return new NextResponse(null, { status: 204 });
  } catch (error) {
    const mapped = themeErrorResponse(error);
    if (mapped) return mapped;
    console.error("Error deleting theme preset:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
