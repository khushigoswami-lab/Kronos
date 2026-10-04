import { NextRequest, NextResponse } from "next/server";
import path from "node:path";
import { copyFile, mkdir } from "node:fs/promises";
import { auth } from "@/lib/auth";
import { authorizeChapterAction } from "@/lib/authorization/chapter-action";
import { prisma } from "@/lib/prisma";
import {
  planSlideAssetCopy,
  rewriteAssetPaths,
} from "@/lib/slide-content-assets";
import { deriveCloneTitle } from "@/lib/ppt/clone-title-helper";
import { Prisma } from "@prisma/client";

interface RouteParams {
  params: Promise<{ chapterId: string; slideId: string }>;
}

// POST /api/chapters/:chapterId/slide-definitions/:slideId/clone
// Duplicates a SlideDefinition with a new unique slideKey, "(Copy)" label
// suffix, inherits section/templateKey/config/isEnabled/slideType/masterLayoutId,
// and is placed immediately after the source in displayOrder.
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
//
// Round 10 / M30 fixes:
//   • The asset planner is now keyed by SlideDefinition.id (UUID) — that's
//     the directory segment the upload route writes to. Previously it was
//     keyed by slideKey, so the prefix match silently produced no copies
//     and clones shared files with their source. See
//     tests/unit/slide-asset-clone-plan.test.mjs and
//     __tests__/r10-clone-asset-paths.test.ts.
//   • masterLayoutId is now copied to the clone (was being dropped, so
//     clones of slides with custom master layouts fell back to defaults).
//   • Belt-and-suspenders title fallback: when the source has no
//     config.title, the clone's config.title is filled in from
//     deriveCloneTitle(src.label) so it doesn't render as "Announcement".
export async function POST(_request: NextRequest, { params }: RouteParams) {
  try {
    const { chapterId, slideId } = await params;
    const authorization = await authorizeChapterAction(await auth(), chapterId, "ppt.edit");
    if (!authorization.ok) return authorization.response;

    const src = await prisma.slideDefinition.findFirst({ where: { id: slideId, chapterId } });
    if (!src) {
      return NextResponse.json({ error: "Slide definition not found" }, { status: 404 });
    }

    let appliedLayoutSnapshot: Prisma.InputJsonValue | typeof Prisma.DbNull =
      (src.appliedLayoutSnapshot ?? Prisma.DbNull) as Prisma.InputJsonValue | typeof Prisma.DbNull;
    if (src.masterLayoutId && src.appliedLayoutSnapshot == null) {
      const layout = await prisma.masterLayout.findFirst({
        where: { id: src.masterLayoutId, chapterId, isArchived: false },
        select: { id: true, document: true },
      });
      if (!layout) return NextResponse.json({ error: "Master layout not found" }, { status: 404 });
      appliedLayoutSnapshot = layout.document as Prisma.InputJsonValue;
    }

    // R11 / M34 — record the cloning admin on the new SlideDefinition + the
    // replicated RoleSlideMapping rows. updateMany shift below intentionally
    // does NOT set updatedBy — those rows are only being shifted to make
    // room, not edited in any meaningful sense.
    // Shift all later slides down by 1 to make room for the clone immediately
    // after the source.
    await prisma.slideDefinition.updateMany({
      where: { chapterId, displayOrder: { gt: src.displayOrder } },
      data: { displayOrder: { increment: 1 } },
    });

    const cloneSlideKey = `${src.slideKey}__clone_${Date.now()}`;

    // Title fallback. Only fill in when the source's config has NO `title`
    // key at all (or it's null/undefined). An explicit empty string is left
    // as-is — it's a user choice, not a missing field.
    const srcConfigObj =
      src.config && typeof src.config === "object" && !Array.isArray(src.config)
        ? (src.config as Record<string, unknown>)
        : {};
    const hasTitleKey =
      Object.prototype.hasOwnProperty.call(srcConfigObj, "title") &&
      srcConfigObj.title !== null &&
      srcConfigObj.title !== undefined;
    const initialConfig: Record<string, unknown> = hasTitleKey
      ? { ...srcConfigObj }
      : { ...srcConfigObj, title: deriveCloneTitle(src.label) };

    // Create the clone row first so we have its id (UUID) — that's the
    // directory segment we need for the asset copy plan, since uploads are
    // stored under /uploads/slide-content/<chapterId>/<slide.id>/. The
    // initial config still references the SOURCE's asset directory; the
    // update below rewrites it once the physical copies are done.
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
        masterLayoutId: src.masterLayoutId,
        appliedLayoutSnapshot,
        config: initialConfig as Prisma.InputJsonValue,
        updatedBy: authorization.actor.userId,
      },
    });

    // Replicate RoleSlideMapping rows so DESIGNATION clones inherit the
    // parent's role binding + templateKey. RoleSlideMapping.slideId stores
    // the slideKey (not the SlideDefinition primary key — see the comment
    // in slide-numbering.ts and generators/designation.ts); uniqueness is
    // scoped to (chapterId, slideId), and cloneSlideKey is time-suffixed,
    // so creating one mapping per source-mapping with the new slideKey is
    // guaranteed not to collide.
    const sourceMappings = await prisma.roleSlideMapping.findMany({
      where: {
        slideId: src.slideKey,
        chapterId,
      },
    });
    if (sourceMappings.length > 0) {
      await prisma.roleSlideMapping.createMany({
        data: sourceMappings.map((m) => ({
          roleDefinitionId: m.roleDefinitionId,
          chapterId,
          slideId: cloneSlideKey,
          templateKey: m.templateKey,
          displayMode: m.displayMode,
          displayOrder: m.displayOrder,
          updatedBy: authorization.actor.userId,
        })),
      });
    }

    // Plan the asset copy keyed by SlideDefinition.id (UUID) — that's the
    // dir segment used by the upload route. Passing slideKey here was the
    // R10 bug: stored paths never matched, so copies = [] and clones shared
    // files with their source.
    const assetPlan = planSlideAssetCopy(
      src.config,
      chapterId,
      src.id,
      clone.id,
    );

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
        clone.id,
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

      // Rewrite the clone's config so its asset paths point at the clone's
      // own UUID directory rather than the source's. Run rewrite on the
      // initialConfig (which already includes the title fallback if any) so
      // we don't drop that fallback during the rewrite.
      const rewrittenConfig = rewriteAssetPaths(
        initialConfig,
        assetPlan.pathMapping,
      );
      await prisma.slideDefinition.update({
        where: { id: clone.id },
        data: {
          config: rewrittenConfig as Prisma.InputJsonValue,
          updatedBy: authorization.actor.userId,
        },
      });
    }

    return NextResponse.json({ data: clone }, { status: 201 });
  } catch (error) {
    console.error("Error cloning slide definition:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
