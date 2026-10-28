import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { randomUUID } from "node:crypto";
import { auth } from "@/lib/auth";
import { authorizeChapterAction, authorizeChapterStatsRead } from "@/lib/authorization/chapter-action";
import { prisma } from "@/lib/prisma";
import {
  deleteAssetFiles,
  diffAssetPaths,
  filterUnreferencedPaths,
} from "@/lib/slide-content-assets";
import { z } from "zod";
import { getPlatformCentralStats } from "@/lib/central-stats";
import { updateChapterStats, updateChapterStatsArchive } from "@/lib/stats-change-history";
import { isStatsSlideKey, hasStatsCards, statsCardsWarning, resolveEffectiveStatsSlideConfig, readStatsJson, StatsConfigError, expectedStatsRevisionSchema } from "@/lib/central-stats-resolver";
import { isLayoutCompatible } from "@/lib/ppt/layout-compat";
import type { MasterLayoutDocument } from "@/lib/ppt/master-layout";
import { SLIDE_TEMPLATE_MAP } from "@/lib/ppt-slides";
import { buildCopyIndex, copyDefinitionMetadata } from '@/lib/ppt/copy-follows-original.mjs';
import { SLIDE_NOTE_MAX_LENGTH } from "@/lib/slide-manager/slide-note";

interface RouteParams {
  params: Promise<{ chapterId: string; slideId: string }>;
}

const SLIDE_TYPES = ["STATIC", "DATA_DRIVEN", "DESIGNATION", "RULES_BASED"] as const;

const updateSlideSchema = z.object({
  expectedRevision: expectedStatsRevisionSchema.optional(),
  label: z.string().min(1).max(200).optional(),
  slideType: z.enum(SLIDE_TYPES).optional(),
  section: z.string().min(1).max(100).optional(),
  templateKey: z.string().min(1).max(100).optional(),
  isEnabled: z.boolean().optional(),
  config: z.any().optional(),
  masterLayoutId: z.string().nullable().optional(),
  isArchived: z.boolean().optional(),
});

// A note write carries ONLY `description`. Anything else in the same body is a 400, never a partial save.
const descriptionOperationSchema = z.object({
  description: z.union([z.string().trim().max(SLIDE_NOTE_MAX_LENGTH), z.null()]),
}).strict();

const isPlainObject = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value);

/**
 * Description-only write. Never merges against the caller's unlocked first read: it locks Chapter, then the slide
 * row (the same order as every other slide writer), rechecks the live actor, re-reads the row, and changes only
 * `config.description`. No asset field changes, so there is no asset cleanup.
 */
async function updateSlideDescription(args: { chapterId: string; slideId: string; actorId: string; body: unknown }) {
  const parsed = descriptionOperationSchema.safeParse(args.body);
  if (!parsed.success) return NextResponse.json({ error: "Validation error", details: parsed.error.flatten() }, { status: 400 });
  const description = parsed.data.description ? parsed.data.description : null; // blank after trim means "remove"
  const { chapterId, slideId, actorId } = args;
  const sameActor = async () => {
    const live = await authorizeChapterAction(await auth(), chapterId, "ppt.edit");
    return live.ok && live.actor.userId === actorId;
  };
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "Chapter" WHERE "id" = ${chapterId} FOR NO KEY UPDATE`;
    await tx.$queryRaw`SELECT "id" FROM "SlideDefinition" WHERE "id" = ${slideId} AND "chapterId" = ${chapterId} FOR UPDATE`;
    if (!(await sameActor())) {
      return NextResponse.json({ code: "FORBIDDEN", error: "You no longer have permission to edit this slide." }, { status: 403 });
    }
    const fresh = await tx.slideDefinition.findFirst({ where: { id: slideId, chapterId } });
    if (!fresh) return NextResponse.json({ error: "Slide definition not found" }, { status: 404 });
    if (fresh.isArchived) {
      return NextResponse.json({ code: "SLIDE_ARCHIVED", error: "Restore this slide from Deleted slides before editing." }, { status: 409 });
    }
    if (fresh.copyOfSlideId) {
      const root = buildCopyIndex(await tx.slideDefinition.findMany({ where: { chapterId } })).rootFor(fresh);
      return NextResponse.json({ code: "COPY_FOLLOWS_ORIGINAL", error: `This slide follows '${root?.label ?? "its original"}'. Edit the original.`, originalId: root?.id ?? null }, { status: 409 });
    }
    const stats = isStatsSlideKey(fresh.slideKey);
    // Stored JSON null counts as {} (non-stats only: on a stats slide it would change the stats projection).
    const stored = fresh.config === null && !stats ? {} : fresh.config;
    if (!isPlainObject(stored)) {
      return NextResponse.json({ code: "SLIDE_CONFIG_UNEDITABLE", error: "This slide's saved content cannot take a note. Contact an administrator." }, { status: 409 });
    }
    const next: Record<string, unknown> = { ...stored };
    delete next.description;
    if (description !== null) next.description = description;
    const data = { config: next as Prisma.InputJsonObject, updatedBy: actorId };
    const where = { id: slideId, chapterId, isArchived: false, copyOfSlideId: null };
    const saved = stats
      // Stats keys are untouched, so updateChapterStats takes its "projection unchanged" plain-update path:
      // no revision bump, no history row. It re-takes the same locks (already held) and rechecks the actor again.
      ? await updateChapterStats(tx, { id: slideId, chapterId, expectedRevision: undefined, actorRef: actorId, data, where, reauthorize: sameActor })
      : await tx.slideDefinition.update({ where, data });
    return NextResponse.json({ data: saved });
  });
}

function copyIntegrityResponse() {
  return NextResponse.json({ code: 'COPY_INTEGRITY_ERROR', error: 'This slide has an invalid copy dependency. Contact an administrator.' }, { status: 409 });
}

async function guardCopyDependencies(tx: Prisma.TransactionClient, chapterId: string, slideId: string) {
  // A corrupt self-FK may cross chapters. Detect existence without exposing metadata.
  const foreign = await tx.slideDefinition.findFirst({ where: { copyOfSlideId: slideId, chapterId: { not: chapterId } }, select: { id: true } });
  if (foreign) return copyIntegrityResponse();
  const copies = await tx.slideDefinition.findMany({ where: { chapterId, copyOfSlideId: slideId, isArchived: false }, select: { id: true, label: true, section: true, displayOrder: true }, orderBy: { displayOrder: 'asc' } });
  return copies.length ? NextResponse.json({ code: 'HAS_COPIES', error: `Remove these copies first: ${copies.map(copy => copy.label).join(', ')}.`, copies }, { status: 409 }) : null;
}

// GET /api/chapters/:chapterId/slide-definitions/:slideId
export async function GET(request: NextRequest, { params }: RouteParams) {
  try {
    const { chapterId, slideId } = await params;
    const statsOnly = request.nextUrl.searchParams.get('stats') === 'true';
    const session = await auth();
    const authorization = statsOnly ? await authorizeChapterStatsRead(session,chapterId) : await authorizeChapterAction(session, chapterId, "ppt.read");
    if (!authorization.ok) return authorization.response;

    const slide = await prisma.slideDefinition.findFirst({ where: { id: slideId, chapterId } });

    if (!slide) {
      return NextResponse.json({ error: "Slide definition not found" }, { status: 404 });
    }

    if (statsOnly) {
      if (!isStatsSlideKey(slide.slideKey)) return NextResponse.json({ error: 'Not a stats slide' }, { status: 404 });
      const centralStats = await getPlatformCentralStats();
      // Return only authorized presence metadata from the chapter-private draft.
      const draft = await prisma.chapterPptDraft.findUnique({where:{chapterId},select:{payloadJson:true}});
      const draftSlides = (draft?.payloadJson as {slides?: Record<string,unknown>} | null)?.slides ?? {};
      const warnings = statsCardsWarning([{slideKey:slide.slideKey,config:slide.config},
        ...(hasStatsCards(slide.slideKey,draftSlides[slide.slideKey]) ? [{slideKey:slide.slideKey,config:draftSlides[slide.slideKey]}] : [])]);
      if (centralStats.available === false && !warnings && !resolveEffectiveStatsSlideConfig(slide.slideKey,slide.config,centralStats).ok) return NextResponse.json({ code: 'STATS_SOURCE_UNAVAILABLE', error: 'Stats could not be loaded' }, { status: 503 });
      return NextResponse.json({ data: { cardsPresent: !!warnings, config: slide.config, statsConfigVersion: slide.statsConfigVersion ?? 0, centralStats } });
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
  let statsWrite = false;
  try {
    const { chapterId, slideId } = await params;
    const authorization = await authorizeChapterAction(await auth(), chapterId, "ppt.edit");
    if (!authorization.ok) return authorization.response;

    const existing = await prisma.slideDefinition.findFirst({ where: { id: slideId, chapterId } });
    if (!existing) {
      return NextResponse.json({ error: "Slide definition not found" }, { status: 404 });
    }

    if (existing.isArchived) {
      return NextResponse.json({ code: 'SLIDE_ARCHIVED', error: 'Restore this slide from Deleted slides before editing.' }, { status: 409 });
    }
    statsWrite = isStatsSlideKey(existing.slideKey);
    const body = statsWrite ? await readStatsJson(request) : await request.json();
    if (isPlainObject(body) && Object.hasOwn(body, "description")) {
      return await updateSlideDescription({ chapterId, slideId, actorId: authorization.actor.userId, body });
    }
    if (existing.copyOfSlideId && ['label', 'config', 'templateKey', 'slideType', 'masterLayoutId', 'appliedLayoutSnapshot', 'copyOfSlideId'].some(key => Object.prototype.hasOwnProperty.call(body, key))) {
      const definitions = await prisma.slideDefinition.findMany({ where: { chapterId } });
      const root = buildCopyIndex(definitions).rootFor(existing);
      return NextResponse.json({ code: 'COPY_FOLLOWS_ORIGINAL', error: `This slide follows '${root?.label ?? 'its original'}'. Edit the original.`, originalId: root?.id ?? null }, { status: 409 });
    }
    const { expectedRevision, ...validated } = (statsWrite ? updateSlideSchema.strict() : updateSlideSchema).parse(body);
    // Use the same recoverable archive operation for the legacy PUT entry point.
    if (validated.isArchived === true) {
      const archiveUrl = new URL(request.url);
      archiveUrl.searchParams.delete('deleteAllCopies');
      if (expectedRevision !== undefined) archiveUrl.searchParams.set('expectedRevision', String(expectedRevision));
      return DELETE(new NextRequest(archiveUrl, { method: 'DELETE' }), { params });
    }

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
    const updateWhere = { id: slideId, chapterId, isArchived: false, ...(contentEdit ? { copyOfSlideId: null } : {}) };
    // The archive predicate also rejects a delete committed after our initial read.
    const slide = isStatsSlideKey(existing.slideKey)
      ? await prisma.$transaction(tx => updateChapterStats(tx, { id: slideId, chapterId, expectedRevision,
          actorRef: authorization.actor.userId, data: updateData, where: updateWhere,
          reauthorize: async () => (await authorizeChapterAction(await auth(), chapterId, "ppt.edit")).ok }))
      : await prisma.slideDefinition.update({ where: updateWhere, data: updateData });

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
    if (error instanceof StatsConfigError) return NextResponse.json({ code: error.code, error: error.code }, { status: error.status });
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025') return NextResponse.json({ code: 'COPY_FOLLOWS_ORIGINAL', error: 'This slide changed while editing. Refresh and edit its original.' }, { status: 409 });
    if (error instanceof z.ZodError) {
      if (statsWrite) return NextResponse.json({ code: 'STATS_CONFIG_INVALID', error: 'Invalid stats configuration' }, { status: 422 });
      return NextResponse.json({ error: "Validation error", details: error.flatten() }, { status: 400 });
    }
    console.error("Error updating slide definition:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

// DELETE archives rows, mappings and assets together for 30-day recovery.
export async function DELETE(request: NextRequest, { params }: RouteParams) {
  try {
    const { chapterId, slideId } = await params;
    const authorization = await authorizeChapterAction(await auth(), chapterId, "ppt.edit");
    if (!authorization.ok) return authorization.response;
    const deleteAllCopies = request.nextUrl.searchParams.get("deleteAllCopies") === "true";

    return await prisma.$transaction(async tx => {
      // Clone uses this same chapter lock. Read only after acquiring it so a
      // concurrent archive cannot be overwritten or have its retention restarted.
      await tx.$queryRaw(Prisma.sql`SELECT "id" FROM "Chapter" WHERE "id" = ${chapterId} FOR NO KEY UPDATE`);
      const existing = await tx.slideDefinition.findFirst({ where: { id: slideId, chapterId } });
      if (!existing) return NextResponse.json({ error: "Slide definition not found" }, { status: 404 });
      if (existing.isArchived) return NextResponse.json({ code: 'SLIDE_ARCHIVED', error: 'This slide is already archived. Restore it from Deleted slides.' }, { status: 409 });

      let allIds = [slideId];
      let statsArchive = isStatsSlideKey(existing.slideKey);
      if (!statsArchive && existing.copyOfSlideId) {
        const [identity] = await tx.$queryRaw<Array<{ stats: boolean }>>`SELECT public.release1_is_stats_definition(${existing.slideKey}, ${existing.copyOfSlideId}) AS stats`;
        statsArchive = identity.stats;
      }
      if (deleteAllCopies) {
        if (existing.copyOfSlideId) return copyIntegrityResponse();
        const copies = await tx.slideDefinition.findMany({
          where: { chapterId, copyOfSlideId: slideId, isArchived: false },
          orderBy: { displayOrder: 'asc' }, select: { id: true, slideKey: true },
        });
        allIds = [slideId, ...copies.map(copy => copy.id)];
        statsArchive ||= copies.some(copy => isStatsSlideKey(copy.slideKey));
        // Check every selected dependency, including foreign/nested corruption.
        const foreign = await tx.slideDefinition.findFirst({
          where: { copyOfSlideId: { in: allIds }, chapterId: { not: chapterId } }, select: { id: true },
        });
        const nested = copies.length ? await tx.slideDefinition.findFirst({
          where: { copyOfSlideId: { in: copies.map(copy => copy.id) } }, select: { id: true },
        }) : null;
        if (foreign || nested) return copyIntegrityResponse();
      } else {
        const response = await guardCopyDependencies(tx, chapterId, slideId);
        if (response) return response;
      }

      const archiveBatchId = randomUUID();
      const archivedAt = new Date();
      if (statsArchive) {
        const supplied = request.nextUrl.searchParams.get('expectedRevision');
        const body = request.body ? await readStatsJson(request) as { expectedRevision?: unknown } : undefined;
        const expectedRevision = body && Object.hasOwn(body, 'expectedRevision') ? body.expectedRevision : (supplied === null ? undefined : supplied.trim() ? Number(supplied) : null);
        await updateChapterStatsArchive(tx, { ids: allIds, chapterId, actorRef: authorization.actor.userId, expectedRevision, expectedSlideId: slideId,
          data: { isArchived: true, archiveBatchId, archivedAt, updatedBy: authorization.actor.userId },
          reauthorize: async () => {
            const live = await authorizeChapterAction(await auth(), chapterId, "ppt.edit");
            return live.ok && live.actor.userId === authorization.actor.userId;
          } });
      } else await tx.slideDefinition.updateMany({
        where: { chapterId, id: { in: allIds }, isArchived: false },
        // isEnabled/order/config/layout and role mappings are the before-image.
        // Never unlink assets while this operation is recoverable.
        data: { isArchived: true, archiveBatchId, archivedAt, updatedBy: authorization.actor.userId },
      });
      return NextResponse.json({ success: true, archived: true, deletedSlideIds: allIds,
        archiveBatchId, archivedAt, recoverableUntil: new Date(archivedAt.getTime() + 30 * 24 * 60 * 60 * 1000), count: allIds.length });
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  } catch (error) {
    if (error instanceof StatsConfigError) return NextResponse.json({ code: error.code, error: error.code }, { status: error.status });
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2034') return NextResponse.json({ code: 'SLIDE_CHANGED', error: 'Slides changed during deletion. Refresh and retry.' }, { status: 409 });
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2003') return copyIntegrityResponse();
    console.error("Error deleting slide definition:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
