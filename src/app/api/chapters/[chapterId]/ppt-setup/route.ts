import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { PptDeckType, PptLayoutOption } from "@prisma/client";
import { auth } from "@/lib/auth";
import { userMayAccessChapterRoute } from "@/lib/chapter-api-access";
import { prisma } from "@/lib/prisma";
import { PPT_DECK_TYPES } from "@/lib/ppt/deck-type";
import { pptLayoutOptionSchema } from "@/lib/ppt/layout-options";

type RouteParams = { params: Promise<{ chapterId: string }> };

const patchSchema = z.object({
  preferredDeckType: z.enum(PPT_DECK_TYPES).optional(),
  pptLayoutOption: pptLayoutOptionSchema.optional(),
  complete: z.boolean().optional(),
});

async function guard(chapterId: string): Promise<{ error?: NextResponse }> {
  const session = await auth();
  if (!session?.user) {
    return { error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  }
  if (session.user.role !== "SUPER_ADMIN" && !(await userMayAccessChapterRoute(session.user, chapterId))) {
    return { error: NextResponse.json({ error: "Forbidden" }, { status: 403 }) };
  }
  return {};
}

export async function GET(_request: NextRequest, { params }: RouteParams) {
  try {
    const { chapterId } = await params;
    const blocked = await guard(chapterId);
    if (blocked.error) return blocked.error;

    const chapter = await prisma.chapter.findUnique({
      where: { id: chapterId },
      select: {
        preferredDeckType: true,
        pptLayoutOption: true,
        pptSetupCompletedAt: true,
      },
    });
    if (!chapter) {
      return NextResponse.json({ error: "Chapter not found" }, { status: 404 });
    }

    return NextResponse.json({
      chapterId,
      preferredDeckType: chapter.preferredDeckType ?? PptDeckType.DEFAULT_MEETING_SEQUENCE,
      pptLayoutOption: chapter.pptLayoutOption ?? PptLayoutOption.CUSTOM,
      pptSetupCompletedAt: chapter.pptSetupCompletedAt,
    });
  } catch (err) {
    console.error("[GET /api/chapters/[chapterId]/ppt-setup] failed:", err);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}

export async function PATCH(request: NextRequest, { params }: RouteParams) {
  try {
    const { chapterId } = await params;
    const blocked = await guard(chapterId);
    if (blocked.error) return blocked.error;

    const body = await request.json().catch(() => null);
    const parsed = patchSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Validation failed", details: parsed.error.flatten() },
        { status: 400 },
      );
    }

    const existing = await prisma.chapter.findUnique({
      where: { id: chapterId },
      select: { pptSetupCompletedAt: true },
    });
    if (!existing) {
      return NextResponse.json({ error: "Chapter not found" }, { status: 404 });
    }

    const data: {
      preferredDeckType?: PptDeckType;
      pptLayoutOption?: PptLayoutOption;
      pptSetupCompletedAt?: Date;
    } = {};
    if (parsed.data.preferredDeckType) {
      data.preferredDeckType = parsed.data.preferredDeckType;
    }
    if (parsed.data.pptLayoutOption) {
      data.pptLayoutOption = parsed.data.pptLayoutOption as PptLayoutOption;
    }
    if (parsed.data.complete && !existing.pptSetupCompletedAt) {
      data.pptSetupCompletedAt = new Date();
    }

    const chapter = await prisma.chapter.update({
      where: { id: chapterId },
      data,
      select: {
        id: true,
        preferredDeckType: true,
        pptLayoutOption: true,
        pptSetupCompletedAt: true,
      },
    });

    return NextResponse.json({
      chapterId: chapter.id,
      preferredDeckType: chapter.preferredDeckType,
      pptLayoutOption: chapter.pptLayoutOption,
      pptSetupCompletedAt: chapter.pptSetupCompletedAt,
    });
  } catch (err) {
    console.error("[PATCH /api/chapters/[chapterId]/ppt-setup] failed:", err);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}
