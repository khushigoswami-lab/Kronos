import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { auth } from "@/lib/auth";
import { authorizeChapterAction } from "@/lib/authorization/chapter-action";
import { prisma } from "@/lib/prisma";
import { TEMPLATE_KEYS } from "@/lib/ppt/template-slots";
import {
  defaultLayoutDocument,
  defaultLayoutName,
  legacyDefaultLayoutNames,
} from "@/lib/ppt/layout-defaults";
import { masterLayoutDocumentSchema } from "@/lib/ppt/master-layout";

// POST /api/master-layout/bootstrap — idempotently seed the chapter with
// the factory-default MasterLayouts (one per templateKey). Skips a matching
// persisted templateKey as well as an exact name, so friendly renames stay
// idempotent. Safe to call repeatedly.
//
// Editor calls this on first /layouts mount when GET returns
// `needsBootstrap: true`, so admins start with a real persisted library
// rather than an in-memory playground that vanishes on Save.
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

    // Read existing names and documents so we know what to skip — keeps the
    // fast path free of P2002 churn when bootstrap follows a friendly rename
    // or a manual delete-and-restore.
    const existing = await prisma.masterLayout.findMany({
      where: { chapterId },
      select: { name: true, document: true },
    });
    const existingNames = new Set(existing.map((e) => e.name));
    const existingTemplateKeys = new Set(
      existing.flatMap((layout) => {
        const parsed = masterLayoutDocumentSchema.safeParse(layout.document);
        return parsed.success && parsed.data.templateKey ? [parsed.data.templateKey] : [];
      }),
    );
    const legacyDefaultTemplateKeys = new Set(
      TEMPLATE_KEYS.filter((templateKey) =>
        legacyDefaultLayoutNames(templateKey).some((name) => existingNames.has(name)),
      ),
    );

    let createdCount = 0;
    let skippedCount = 0;

    for (const templateKey of TEMPLATE_KEYS) {
      const name = defaultLayoutName(templateKey);
      if (
        existingNames.has(name) ||
        existingTemplateKeys.has(templateKey) ||
        legacyDefaultTemplateKeys.has(templateKey)
      ) {
        skippedCount += 1;
        continue;
      }
      try {
        await prisma.masterLayout.create({
          data: {
            chapterId,
            name,
            description: `Starter layout for ${templateKey} — edit, duplicate, or archive as needed.`,
            document: defaultLayoutDocument(templateKey),
            createdBy: authorization.actor.userId,
            updatedBy: authorization.actor.userId,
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
