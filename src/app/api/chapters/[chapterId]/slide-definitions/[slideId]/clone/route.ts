import { NextRequest, NextResponse } from "next/server";
import path from "node:path";
import { copyFile, mkdir } from "node:fs/promises";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import {
  planSlideAssetCopy,
  rewriteAssetPaths,
} from "@/lib/slide-content-assets";
import type { Prisma } from "@prisma/client";

interface RouteParams {
  params: Promise<{ chapterId: string; slideId: string }>;
}

// POST /api/chapters/:chapterId/slide-definitions/:slideId/clone
// Duplicates a SlideDefinition with a new unique slideKey, "(Copy)" label
// suffix, inherits section/templateKey/config/isEnabled/slideType, and is
// placed immediately after the source in displayOrder.
//
// Round 5 N2:
//   • Replicates the source's RoleSlideMapping rows so DESIGNATION clones
//     inherit the parent role binding + per-mapping templateKey. Without
//     this the clone falls through to the generic single_person template
//     (literal "Announcement" title + "No Photo" placeholder) and gets
//     skipped by slide-numbering since no role drives it.
//   • Physically copies asset files referenced in the source's config
//     into the clone's own slide directory, then rewrites the cloned
//     config to point at those new paths. Without this the clone shares
//     file references with the source — editing/deleting the source
//     unlinks files the clone depends on, leaving it blank.
export async function POST(_request: NextRequest, { params }: RouteParams) {
  try {
    const session = await auth();
    const { chapterId, slideId } = await params;

    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    if (session.user.role === "CHAPTER_ADMIN" && session.user.chapterId !== chapterId) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const src = await prisma.slideDefinition.findUnique({ where: { id: slideId } });
    if (!src || src.chapterId !== chapterId) {
      return NextResponse.json({ error: "Slide definition not found" }, { status: 404 });
    }

    // Shift all later slides down by 1 to make room for the clone immediately
    // after the source.
    await prisma.slideDefinition.updateMany({
      where: { chapterId, displayOrder: { gt: src.displayOrder } },
      data: { displayOrder: { increment: 1 } },
    });

    const cloneSlideKey = `${src.slideKey}__clone_${Date.now()}`;

    // Plan the asset copy BEFORE creating the row so we can store the rewritten
    // config from the start. The plan may be empty (no assets); that's fine —
    // both copies[] and pathMapping{} return empty in that case.
    const assetPlan = planSlideAssetCopy(
      src.config,
      chapterId,
      src.slideKey,
      cloneSlideKey,
    );
    const rewrittenConfig =
      assetPlan.copies.length > 0
        ? rewriteAssetPaths(src.config, assetPlan.pathMapping)
        : src.config;

    const clone = await prisma.slideDefinition.create({
      data: {
        chapterId,
        slideKey: cloneSlideKey,
        label: `${src.label} (Copy)`,
        slideType: src.slideType,
        section: src.section,
        templateKey: src.templateKey,
        isEnabled: src.isEnabled,
        isCustom: true,
        displayOrder: src.displayOrder + 1,
        config: (rewrittenConfig ?? {}) as Prisma.InputJsonValue,
      },
    });

    // Replicate RoleSlideMapping rows so DESIGNATION clones inherit the
    // parent's role binding + templateKey. RoleSlideMapping.slideId stores
    // the slideKey (not the SlideDefinition primary key — see the comment
    // in slide-numbering.ts and generators/designation.ts) and is @unique,
    // so creating one mapping per source-mapping with the new slideKey
    // is guaranteed not to collide.
    const sourceMappings = await prisma.roleSlideMapping.findMany({
      where: {
        slideId: src.slideKey,
        roleDefinition: { chapterId },
      },
    });
    if (sourceMappings.length > 0) {
      await prisma.roleSlideMapping.createMany({
        data: sourceMappings.map((m) => ({
          roleDefinitionId: m.roleDefinitionId,
          slideId: cloneSlideKey,
          templateKey: m.templateKey,
          displayMode: m.displayMode,
          displayOrder: m.displayOrder,
        })),
      });
    }

    // Copy asset files into the clone's slide directory. Awaited because the
    // clone is useless if the files aren't there. Errors are logged but don't
    // roll back the row — the user can edit the slide to fix any missing
    // assets, and our failure mode is "clone shows broken images" rather than
    // "clone insertion failed leaving the deck half-modified".
    if (assetPlan.copies.length > 0) {
      const publicDir = path.join(process.cwd(), "public");
      const cloneDirAbs = path.join(
        publicDir,
        "uploads",
        "slide-content",
        chapterId,
        cloneSlideKey,
      );
      try {
        await mkdir(cloneDirAbs, { recursive: true });
      } catch (err) {
        console.error("Clone asset mkdir failed:", err);
      }
      for (const { from, to } of assetPlan.copies) {
        const fromAbs = path.join(publicDir, from.replace(/^\//, ""));
        const toAbs = path.join(publicDir, to.replace(/^\//, ""));
        try {
          await copyFile(fromAbs, toAbs);
        } catch (err) {
          console.error(`Clone asset copy failed (${from} → ${to}):`, err);
        }
      }
    }

    return NextResponse.json({ data: clone }, { status: 201 });
  } catch (error) {
    console.error("Error cloning slide definition:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
