import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { auth } from "@/lib/auth";
import { authorizeChapterAction } from "@/lib/authorization/chapter-action";
import { prisma } from "@/lib/prisma";
import {
  collectAssetPaths,
  deleteAssetFiles,
  diffAssetPaths,
  filterUnreferencedPaths,
} from "@/lib/slide-content-assets";
import { z } from "zod";
import { isLayoutCompatible } from "@/lib/ppt/layout-compat";
import type { MasterLayoutDocument } from "@/lib/ppt/master-layout";
import { SLIDE_TEMPLATE_MAP } from "@/lib/ppt-slides";
import { buildCopyIndex, copyDefinitionMetadata } from '@/lib/ppt/copy-follows-original.mjs';

interface RouteParams {
  params: Promise<{ chapterId: string; slideId: string }>;
}

const SLIDE_TYPES = ["STATIC", "DATA_DRIVEN", "DESIGNATION", "RULES_BASED"] as const;

const updateSlideSchema = z.object({
  label: z.string().min(1).max(200).optional(),
  slideType: z.enum(SLIDE_TYPES).optional(),
  section: z.string().min(1).max(100).optional(),
  templateKey: z.string().min(1).max(100).optional(),
  isEnabled: z.boolean().optional(),
  config: z.any().optional(),
  masterLayoutId: z.string().nullable().optional(),
  isArchived: z.boolean().optional(),
});

function copyIntegrityResponse() {
  return NextResponse.json({ code: 'COPY_INTEGRITY_ERROR', error: 'This slide has an invalid copy dependency. Contact an administrator.' }, { status: 409 });
}

async function guardCopyDependencies(tx: Prisma.TransactionClient, chapterId: string, slideId: string) {
  // A corrupt self-FK may cross chapters. Detect existence without exposing metadata.
  const foreign = await tx.slideDefinition.findFirst({ where: { copyOfSlideId: slideId, chapterId: { not: chapterId } }, select: { id: true } });
  if (foreign) return copyIntegrityResponse();
  const copies = await tx.slideDefinition.findMany({ where: { chapterId, copyOfSlideId: slideId }, select: { id: true, label: true, section: true, displayOrder: true }, orderBy: { displayOrder: 'asc' } });
  return copies.length ? NextResponse.json({ code: 'HAS_COPIES', error: `Remove these copies first: ${copies.map(copy => copy.label).join(', ')}.`, copies }, { status: 409 }) : null;
}

// GET /api/chapters/:chapterId/slide-definitions/:slideId
export async function GET(request: NextRequest, { params }: RouteParams) {
  try {
    const { chapterId, slideId } = await params;
    const authorization = await authorizeChapterAction(await auth(), chapterId, "ppt.read");
    if (!authorization.ok) return authorization.response;

    const slide = await prisma.slideDefinition.findFirst({ where: { id: slideId, chapterId } });

    if (!slide) {
      return NextResponse.json({ error: "Slide definition not found" }, { status: 404 });
    }

    const definitions = await prisma.slideDefinition.findMany({ where: { chapterId } });
    return NextResponse.json({ data: { ...slide, ...copyDefinitionMetadata(slide, definitions) } });
  } catch (error) {
    console.error("Error fetching slide definition:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

// PUT /api/chapters/:chapterId/slide-definitions/:slideId
export async function PUT(request: NextRequest, { params }: RouteParams) {
  try {
    const { chapterId, slideId } = await params;
    const authorization = await authorizeChapterAction(await auth(), chapterId, "ppt.edit");
    if (!authorization.ok) return authorization.response;

    const existing = await prisma.slideDefinition.findFirst({ where: { id: slideId, chapterId } });
    if (!existing) {
      return NextResponse.json({ error: "Slide definition not found" }, { status: 404 });
    }

    const body = await request.json();
    if (existing.copyOfSlideId && ['label', 'config', 'templateKey', 'slideType', 'masterLayoutId', 'appliedLayoutSnapshot', 'copyOfSlideId'].some(key => Object.prototype.hasOwnProperty.call(body, key))) {
      const definitions = await prisma.slideDefinition.findMany({ where: { chapterId } });
      const root = buildCopyIndex(definitions).rootFor(existing);
      return NextResponse.json({ code: 'COPY_FOLLOWS_ORIGINAL', error: `This slide follows '${root?.label ?? 'its original'}'. Edit the original.`, originalId: root?.id ?? null }, { status: 409 });
    }
    const validated = updateSlideSchema.parse(body);

    let appliedLayoutSnapshot: Prisma.InputJsonValue | typeof Prisma.DbNull | undefined;
    if (validated.masterLayoutId) {
      const layout = await prisma.masterLayout.findFirst({
        where: { id: validated.masterLayoutId, chapterId, isArchived: false },
        select: { id: true, document: true },
      });
      if (!layout) return NextResponse.json({ error: "Master layout not found" }, { status: 404 });
      const templateKey = validated.templateKey?.trim() || existing.templateKey?.trim() || SLIDE_TEMPLATE_MAP[existing.slideKey] || null;
      if (!isLayoutCompatible(templateKey, layout.document as MasterLayoutDocument)) {
        return NextResponse.json(
          { error: `${templateKey ?? existing.slideType} slides require an ${templateKey ?? "compatible"}-compatible layout` },
          { status: 422 },
        );
      }
      appliedLayoutSnapshot = layout.document as Prisma.InputJsonValue;
    } else if (Object.prototype.hasOwnProperty.call(validated, "masterLayoutId")) {
      appliedLayoutSnapshot = Prisma.DbNull;
    }

    const oldConfig = existing.config;

    // R11 / M34 — record who made the edit. Falls back to null when the
    // mutation is reached without a session (defensive; this route is
    // session-gated above, so in practice actor is non-null here).
    const updateData = {
        ...validated,
        ...(appliedLayoutSnapshot !== undefined ? { appliedLayoutSnapshot } : {}),
        updatedBy: authorization.actor.userId,
    };
    const contentEdit = ['label', 'config', 'templateKey', 'slideType', 'masterLayoutId'].some(key => Object.prototype.hasOwnProperty.call(validated, key));
    const updateWhere = { id: slideId, chapterId, ...(contentEdit ? { copyOfSlideId: null } : {}) };
    let slide;
    if (validated.isArchived) {
      const result = await prisma.$transaction(async tx => {
        await tx.$queryRaw(Prisma.sql`SELECT "id" FROM "Chapter" WHERE "id" = ${chapterId} FOR UPDATE`);
        const response = await guardCopyDependencies(tx, chapterId, slideId);
        if (response) return { data: null, response };
        return { data: await tx.slideDefinition.update({ where: updateWhere, data: updateData }), response: null };
      });
      if (result.response) return result.response;
      slide = result.data;
    } else {
      // A conversion committed after the initial read must invalidate a content edit.
      slide = await prisma.slideDefinition.update({ where: updateWhere, data: updateData });
    }

    // Fire-and-forget: delete any asset files that were replaced or removed
    // by this update. Awaiting would penalize the response for filesystem I/O
    // that's purely cleanup; logging is enough for debugging if it fails.
    //
    // Round 5 N2 (Fix D): defense-in-depth refcount before unlink. New clones
    // get their own asset directory (Fix B), but old clones created before
    // that change may still share asset paths with the source. We refuse to
    // unlink any path another SlideDefinition's config still references.
    const nextConfig =
      validated.config !== undefined ? validated.config : oldConfig;
    const orphans = diffAssetPaths(oldConfig, nextConfig);
    if (orphans.length > 0) {
      const siblings = await prisma.slideDefinition.findMany({
        where: { chapterId, id: { not: slideId } },
        select: { config: true },
      });
      const safeToUnlink = filterUnreferencedPaths(
        orphans,
        siblings.map((s) => s.config),
      );
      if (safeToUnlink.length > 0) {
        void deleteAssetFiles(safeToUnlink)
          .then((result) => {
            if (result.failed.length > 0) {
              console.error("Slide content cleanup had failures (PUT):", result.failed);
            }
          })
          .catch((err) => console.error("Slide content cleanup threw (PUT):", err));
      }
    }

    return NextResponse.json({ data: slide });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025') return NextResponse.json({ code: 'COPY_FOLLOWS_ORIGINAL', error: 'This slide changed while editing. Refresh and edit its original.' }, { status: 409 });
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: "Validation error", details: error.flatten() }, { status: 400 });
    }
    console.error("Error updating slide definition:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

// DELETE /api/chapters/:chapterId/slide-definitions/:slideId — only custom slides
export async function DELETE(request: NextRequest, { params }: RouteParams) {
  try {
    const { chapterId, slideId } = await params;
    const authorization = await authorizeChapterAction(await auth(), chapterId, "ppt.edit");
    if (!authorization.ok) return authorization.response;

    const existing = await prisma.slideDefinition.findFirst({ where: { id: slideId, chapterId } });
    if (!existing) {
      return NextResponse.json({ error: "Slide definition not found" }, { status: 404 });
    }

    const deleteAllCopies = request.nextUrl.searchParams.get("deleteAllCopies") === "true";

    if (deleteAllCopies) {
      const result = await prisma.$transaction(async tx => {
        await tx.$queryRaw(Prisma.sql`SELECT "id" FROM "Chapter" WHERE "id" = ${chapterId} FOR UPDATE`);
        const foreign = await tx.slideDefinition.findFirst({ where: { copyOfSlideId: slideId, chapterId: { not: chapterId } }, select: { id: true } });
        if (foreign) return { response: copyIntegrityResponse(), data: null };
        const copies = await tx.slideDefinition.findMany({ where: { chapterId, copyOfSlideId: slideId, isArchived: false }, select: { id: true, label: true } });
        const allIds = [slideId, ...copies.map(c => c.id)];
        await tx.slideDefinition.updateMany({
          where: { chapterId, id: { in: allIds } },
          data: { isArchived: true, isEnabled: false, updatedBy: authorization.actor.userId },
        });
        return { response: null, data: { success: true, archived: true, deletedSlideIds: allIds, count: allIds.length } };
      });
      if (result.response) return result.response;
      return NextResponse.json(result.data);
    }

    if (!existing.isCustom) {
      const result = await prisma.$transaction(async tx => {
        await tx.$queryRaw(Prisma.sql`SELECT "id" FROM "Chapter" WHERE "id" = ${chapterId} FOR UPDATE`);
        const response = await guardCopyDependencies(tx, chapterId, slideId);
        if (response) return { data: null, response };
        return { data: await tx.slideDefinition.update({ where: { id: slideId, chapterId }, data: { isArchived: true, isEnabled: false, updatedBy: authorization.actor.userId } }), response: null };
      });
      if (result.response) return result.response;
      return NextResponse.json({ data: result.data, archived: true, deletedSlideIds: [slideId] });
    }

    // Serialize with copy creation and guard all dependencies before any mutation.
    const deleted = await prisma.$transaction(async tx => {
      await tx.$queryRaw(Prisma.sql`SELECT "id" FROM "Chapter" WHERE "id" = ${chapterId} FOR UPDATE`);
      const response = await guardCopyDependencies(tx, chapterId, slideId);
      if (response) return { response };
      await tx.roleSlideMapping.deleteMany({ where: { chapterId, slideId: existing.slideKey } });
      await tx.slideDefinition.delete({ where: { id: slideId, chapterId } });
      return { response: null };
    });
    if (deleted.response) return deleted.response;

    // Unlink only after the guarded deletion committed. Shared paths remain protected.
    const assetPaths = collectAssetPaths(existing.config);
    if (assetPaths.length > 0) {
      const siblings = await prisma.slideDefinition.findMany({
        where: { chapterId, id: { not: slideId } },
        select: { config: true },
      });
      const safeToUnlink = filterUnreferencedPaths(
        assetPaths,
        siblings.map((s) => s.config),
      );
      if (safeToUnlink.length > 0) {
        const result = await deleteAssetFiles(safeToUnlink);
        if (result.failed.length > 0) {
          console.error(
            "Slide content cleanup had failures during delete:",
            result.failed
          );
        }
      }
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2003') return copyIntegrityResponse();
    console.error("Error deleting slide definition:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
