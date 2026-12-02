import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { authorizeChapterAction } from "@/lib/authorization/chapter-action";
import { prisma } from "@/lib/prisma";
import { ensureManagedStarterLayoutsAndLinks } from "@/lib/seedRoleDefaults";

// POST /api/master-layout/bootstrap — idempotently seed the chapter with
// the managed BNI starter MasterLayouts (one per active renderer family) and
// non-destructively repair any SlideDefinition rows missing MasterLayout links.
// Skips a matching persisted templateKey as well as an exact or legacy name,
// so friendly renames and existing starters stay idempotent.
export async function POST(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const requestedChapterId = searchParams.get("chapterId");
    const authorization = await authorizeChapterAction(await auth(), requestedChapterId, "ppt.edit");
    if (!authorization.ok) return authorization.response;
    const chapterId = authorization.actor.chapterId;
    if (!chapterId) {
      return NextResponse.json({ error: "An explicit chapter context is required" }, { status: 400 });
    }

    const { created, skipped, repaired } = await ensureManagedStarterLayoutsAndLinks(
      prisma,
      chapterId,
      {
        actorUserId: authorization.actor.userId,
        fallbackToCatalog: true,
        skipExistingTemplateKeys: true,
      },
    );

    const layouts = await prisma.masterLayout.findMany({
      where: { chapterId, isArchived: false },
      select: {
        id: true,
        chapterId: true,
        name: true,
        description: true,
        thumbnailUrl: true,
        schemaVersion: true,
        isArchived: true,
        createdAt: true,
        updatedAt: true,
      },
      orderBy: [{ updatedAt: "desc" }],
    });

    return NextResponse.json({
      created,
      skipped,
      repaired,
      layouts,
    });
  } catch (err) {
    console.error("[POST /api/master-layout/bootstrap] failed:", err);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}
