import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { TEMPLATE_KEYS } from "@/lib/ppt/template-slots";
import { defaultLayoutDocument, defaultLayoutName } from "@/lib/ppt/layout-defaults";
import { resolveChapterContext } from "../_chapter";

// POST /api/master-layout/bootstrap — idempotently seed the chapter with
// the 26 factory-default MasterLayouts (one per templateKey). Skips any
// (chapterId, name) pair that already exists. Safe to call repeatedly.
//
// Editor calls this on first /layouts mount when GET returns
// `needsBootstrap: true`, so admins start with a real persisted library
// rather than an in-memory playground that vanishes on Save.
export async function POST(request: NextRequest) {
  try {
    const session = await auth();
    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    if (
      session.user.role !== "SUPER_ADMIN" &&
      session.user.role !== "CHAPTER_ADMIN"
    ) {
      return NextResponse.json(
        { error: "Forbidden — admin role required to bootstrap layouts" },
        { status: 403 },
      );
    }

    const { searchParams } = new URL(request.url);
    const requestedChapterId = searchParams.get("chapterId");
    const ctx = await resolveChapterContext(session, requestedChapterId);
    if (!ctx.ok) {
      return NextResponse.json({ error: ctx.error }, { status: ctx.status });
    }
    const chapterId = ctx.chapterId;

    if (session.user.role !== "SUPER_ADMIN" && !(session.user.planKeys ?? []).includes("ppt")) {
      return NextResponse.json(
        { error: "This chapter does not have the ppt plan." },
        { status: 403 }
      );
    }

    // Read existing names so we know what to skip — keeps the fast path
    // free of P2002 churn when the bootstrap is called on a partially-seeded
    // chapter (e.g. after a manual delete-and-restore).
    const existing = await prisma.masterLayout.findMany({
      where: { chapterId },
      select: { name: true },
    });
    const existingNames = new Set(existing.map((e) => e.name));

    let createdCount = 0;
    let skippedCount = 0;

    for (const templateKey of TEMPLATE_KEYS) {
      const name = defaultLayoutName(templateKey);
      if (existingNames.has(name)) {
        skippedCount += 1;
        continue;
      }
      try {
        await prisma.masterLayout.create({
          data: {
            chapterId,
            name,
            description: `Factory default for ${templateKey} — edit, duplicate, or archive as needed.`,
            document: defaultLayoutDocument(templateKey),
            createdBy: session.user.id,
            updatedBy: session.user.id,
          },
        });
        createdCount += 1;
      } catch (err) {
        // Race with a concurrent bootstrap call — treat the unique-violation
        // path as an idempotent skip rather than a hard error.
        if (
          err instanceof Prisma.PrismaClientKnownRequestError &&
          err.code === "P2002"
        ) {
          skippedCount += 1;
          continue;
        }
        throw err;
      }
    }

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
      created: createdCount,
      skipped: skippedCount,
      layouts,
    });
  } catch (err) {
    console.error("[POST /api/master-layout/bootstrap] failed:", err);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}
