import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { authorizeChapterAction } from "@/lib/authorization/chapter-action";
import { prisma } from "@/lib/prisma";
import type { Prisma } from "@prisma/client";
import {
  defaultBrand,
  parseStoredBrand,
  themeRowToBrand,
  toPresetDetail,
  toPresetSummary,
} from "@/lib/ppt/theme-presets";
import {
  ThemePresetConflictError,
  ThemePresetNotFoundError,
  themeErrorResponse,
} from "@/lib/ppt/theme-presets-http";

interface RouteParams {
  params: Promise<{ chapterId: string }>;
}

const createBodySchema = z.object({
  name: z.string().trim().min(1).max(60),
  fromPresetId: z.string().min(1).max(100).optional(),
});

// GET /api/chapters/:chapterId/theme-presets — active first, then by name
export async function GET(_req: NextRequest, { params }: RouteParams) {
  try {
    const { chapterId } = await params;
    const authorization = await authorizeChapterAction(await auth(), chapterId, "ppt.read");
    if (!authorization.ok) return authorization.response;

    const presets = await prisma.chapterThemePreset.findMany({
      where: { chapterId },
      orderBy: [{ isActive: "desc" }, { name: "asc" }],
    });
    return NextResponse.json({ data: presets.map(toPresetSummary) });
  } catch (error) {
    console.error("Error listing theme presets:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

// POST /api/chapters/:chapterId/theme-presets — create a (never active) preset from another preset,
// the current ChapterTheme row, or the defaults
export async function POST(request: NextRequest, { params }: RouteParams) {
  try {
    const { chapterId } = await params;
    const authorization = await authorizeChapterAction(await auth(), chapterId, "ppt.edit");
    if (!authorization.ok) return authorization.response;

    const body = createBodySchema.parse(await request.json());

    const created = await prisma.$transaction(async (tx) => {
      if (await tx.chapterThemePreset.findFirst({ where: { chapterId, name: body.name }, select: { id: true } })) {
        throw new ThemePresetConflictError("A theme preset with this name already exists");
      }

      let brand;
      if (body.fromPresetId) {
        const source = await tx.chapterThemePreset.findFirst({ where: { id: body.fromPresetId, chapterId } });
        if (!source) throw new ThemePresetNotFoundError();
        brand = parseStoredBrand(source.brand);
      } else {
        const row = await tx.chapterTheme.findUnique({ where: { chapterId } });
        brand = row ? themeRowToBrand(row as unknown as Record<string, unknown>) : defaultBrand();
      }

      return tx.chapterThemePreset.create({
        data: {
          chapterId,
          name: body.name,
          isActive: false,
          brand: brand as Prisma.InputJsonValue,
          createdBy: authorization.actor.userId,
          updatedBy: authorization.actor.userId,
        },
      });
    });

    return NextResponse.json({ data: toPresetDetail(created) }, { status: 201 });
  } catch (error) {
    const mapped = themeErrorResponse(error);
    if (mapped) return mapped;
    console.error("Error creating theme preset:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
