import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { userMayAccessChapterRoute } from "@/lib/chapter-api-access";
import { prisma } from "@/lib/prisma";
import { Prisma } from "@prisma/client";
import { z } from "zod";

type RouteParams = { params: Promise<{ chapterId: string }> };

const patchSettingsSchema = z.object({
  maxPerSlide: z.number().int().min(1).max(50).optional(),
  championsMaxSlidePages: z.number().int().min(1).max(20).nullable().optional(),
  settingsTabVisibility: z
    .object({
      chapter: z.boolean().optional(),
      presentations: z.boolean().optional(),
      automation: z.boolean().optional(),
      rules: z.boolean().optional(),
      account: z.boolean().optional(),
    })
    .optional(),
});

// GET /api/chapters/:chapterId/settings - return the chapter.settings JSON blob
export async function GET(_request: NextRequest, { params }: RouteParams) {
  try {
    const session = await auth();
    const { chapterId } = await params;

    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    if (
      session.user.role !== "SUPER_ADMIN" && !(await userMayAccessChapterRoute(session.user, chapterId))
    ) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const chapter = await prisma.chapter.findUnique({
      where: { id: chapterId },
      select: { settings: true },
    });

    if (!chapter) {
      return NextResponse.json({ error: "Chapter not found" }, { status: 404 });
    }

    const settings = (chapter.settings ?? {}) as Record<string, unknown>;
    return NextResponse.json({ data: settings });
  } catch (error) {
    console.error("Error fetching chapter settings:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

// PATCH /api/chapters/:chapterId/settings - merge partial settings into chapter.settings
export async function PATCH(request: NextRequest, { params }: RouteParams) {
  try {
    const session = await auth();
    const { chapterId } = await params;

    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    if (
      session.user.role !== "SUPER_ADMIN" && !(await userMayAccessChapterRoute(session.user, chapterId))
    ) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const body = await request.json();
    const parsed = patchSettingsSchema.parse(body);

    // Only Super Admin may change which Settings tabs chapter users can see.
    if (parsed.settingsTabVisibility !== undefined && session.user.role !== "SUPER_ADMIN") {
      return NextResponse.json(
        { error: "Only Super Admin can update settings visibility" },
        { status: 403 }
      );
    }

    const existing = await prisma.chapter.findUnique({
      where: { id: chapterId },
      select: { settings: true },
    });

    if (!existing) {
      return NextResponse.json({ error: "Chapter not found" }, { status: 404 });
    }

    const current = (existing.settings ?? {}) as Record<string, unknown>;
    const merged: Record<string, unknown> = { ...current, ...parsed };

    const updated = await prisma.chapter.update({
      where: { id: chapterId },
      data: { settings: merged as Prisma.InputJsonValue },
      select: { settings: true },
    });

    const settings = (updated.settings ?? {}) as Record<string, unknown>;
    return NextResponse.json({ data: settings });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { error: "Validation error", details: error.flatten() },
        { status: 400 }
      );
    }
    console.error("Error updating chapter settings:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
