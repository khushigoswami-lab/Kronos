import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { PptLayoutOption } from "@prisma/client";
import { auth } from "@/lib/auth";
import { userMayAccessChapterRoute } from "@/lib/chapter-api-access";
import { prisma } from "@/lib/prisma";
import { pptLayoutOptionSchema } from "@/lib/ppt/layout-options";

type RouteParams = { params: Promise<{ chapterId: string }> };

// GET / PATCH /api/chapters/[chapterId]/ppt-layout-option
//
// The ONLY read/write path for Chapter.pptLayoutOption — the chapter's
// deck layout preset selection ("PPT Layout Options"). The value is consumed
// at deck generation time (generate-bundle, auto-generate, preview-slide)
// via resolveChapterLayoutSource. Auth mirrors the active-layout route:
// session → SUPER_ADMIN or same-chapter → ppt plan gate.
async function guard(chapterId: string): Promise<{ error?: NextResponse }> {
  const session = await auth();
  if (!session?.user) {
    return { error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  }
  if (session.user.role !== "SUPER_ADMIN" && !(await userMayAccessChapterRoute(session.user, chapterId))) {
    return { error: NextResponse.json({ error: "Forbidden" }, { status: 403 }) };
  }
  if (session.user.role !== "SUPER_ADMIN" && !(session.user.planKeys ?? []).includes("ppt")) {
    return {
      error: NextResponse.json(
        { error: "This chapter does not have the ppt plan." },
        { status: 403 },
      ),
    };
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
      select: { pptLayoutOption: true },
    });
    if (!chapter) {
      return NextResponse.json({ error: "Chapter not found" }, { status: 404 });
    }

    return NextResponse.json({
      chapterId,
      pptLayoutOption: chapter.pptLayoutOption ?? PptLayoutOption.CUSTOM,
    });
  } catch (err) {
    console.error("[GET /api/chapters/[chapterId]/ppt-layout-option] failed:", err);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}

export async function PATCH(request: NextRequest, { params }: RouteParams) {
  try {
    const { chapterId } = await params;
    const blocked = await guard(chapterId);
    if (blocked.error) return blocked.error;

    const body = await request.json().catch(() => null);
    const parsed = z.object({ pptLayoutOption: pptLayoutOptionSchema }).safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Validation failed", details: parsed.error.flatten() },
        { status: 400 },
      );
    }

    const chapter = await prisma.chapter.update({
      where: { id: chapterId },
      data: { pptLayoutOption: parsed.data.pptLayoutOption },
      select: { id: true, pptLayoutOption: true },
    });

    return NextResponse.json({ chapterId: chapter.id, pptLayoutOption: chapter.pptLayoutOption });
  } catch (err) {
    console.error("[PATCH /api/chapters/[chapterId]/ppt-layout-option] failed:", err);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}
