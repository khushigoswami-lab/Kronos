import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { authorizeChapterAction } from "@/lib/authorization/chapter-action";
import { prisma } from "@/lib/prisma";
import { z } from "zod";
import { Prisma } from "@prisma/client";
import { updateChapterStatsArchive } from "@/lib/stats-change-history";
import { isStatsSlideKey, StatsConfigError } from "@/lib/central-stats-resolver";
import { buildCopyIndex, copyDefinitionMetadata } from "@/lib/ppt/copy-follows-original.mjs";

interface RouteParams {
  params: Promise<{ chapterId: string }>;
}

const restoreSchema = z.object({
  slideIds: z.array(z.string().min(1)).min(1),
});

// POST /api/chapters/:chapterId/slide-definitions/restore
export async function POST(request: NextRequest, { params }: RouteParams) {
  try {
    const { chapterId } = await params;
    const authorization = await authorizeChapterAction(await auth(), chapterId, "ppt.edit");
    if (!authorization.ok) return authorization.response;

    const body = await request.json();
    const { slideIds } = restoreSchema.parse(body);

    const requestedIds = [...new Set(slideIds)];
    return await prisma.$transaction(async tx => {
      // Serialize restore with archive/copy creation; validate the entire set
      // under the lock before changing any row.
      await tx.$queryRaw(Prisma.sql`SELECT "id" FROM "Chapter" WHERE "id" = ${chapterId} FOR NO KEY UPDATE`);
      // Recovery validation and copy metadata need identity/order, not every
      // chapter config and saved layout inside the interactive transaction.
      const definitions = await tx.slideDefinition.findMany({ where: { chapterId }, select: {
        id: true, chapterId: true, slideKey: true, label: true, section: true,
        displayOrder: true, copyOfSlideId: true, isArchived: true,
        archiveBatchId: true, archivedAt: true,
      } });
      const requested = new Set(requestedIds);
      const slides = definitions.filter(slide => requested.has(slide.id));
      if (slides.length !== requestedIds.length) {
        return NextResponse.json({ error: "One or more slide definitions were not found in this chapter" }, { status: 404 });
      }
      if (slides.some(slide => !slide.isArchived)) {
        return NextResponse.json({ code: 'RESTORE_CONFLICT', error: 'Only archived slides can be restored. Refresh Deleted slides.' }, { status: 409 });
      }
      const now = Date.now();
      if (slides.some(slide => slide.archivedAt && now - slide.archivedAt.getTime() > 30 * 24 * 60 * 60 * 1000)) {
        return NextResponse.json({ code: 'RECOVERY_EXPIRED', error: 'The 30-day recovery period has expired. The archived rows are retained.' }, { status: 410 });
      }
      const batches = new Set(slides.map(slide => slide.archiveBatchId).filter((id): id is string => Boolean(id)));
      if (definitions.some(slide => slide.isArchived && slide.archiveBatchId && batches.has(slide.archiveBatchId) && !requested.has(slide.id))) {
        return NextResponse.json({ code: 'RESTORE_BATCH_REQUIRED', error: 'Restore the complete deletion from Deleted slides, including its copies.' }, { status: 409 });
      }
      const foreign = await tx.slideDefinition.findFirst({
        where: { chapterId: { not: chapterId }, OR: [
          { copyOfSlideId: { in: requestedIds } },
          ...(batches.size ? [{ archiveBatchId: { in: [...batches] } }] : []),
        ] }, select: { id: true },
      });
      if (foreign) return NextResponse.json({ code: 'COPY_INTEGRITY_ERROR', error: 'This deletion has an invalid chapter dependency.' }, { status: 409 });
      const projected = definitions.map(slide => requested.has(slide.id) ? { ...slide, isArchived: false } : slide);
      const index = buildCopyIndex(projected);
      if (projected.some(slide => requested.has(slide.id) && slide.copyOfSlideId && !index.rootFor(slide))) {
        return NextResponse.json({ code: 'COPY_INTEGRITY_ERROR', error: 'Restore the available original with its copies.' }, { status: 409 });
      }
      // Reorder/copy insertion may have reused an archived position. Keep all
      // unique saved positions and the live relative order; at a collision the
      // recovered row takes its saved position and following rows move forward.
      const liveOrder = projected.filter(slide => !slide.isArchived).sort((a, b) =>
        a.displayOrder - b.displayOrder || Number(requested.has(b.id)) - Number(requested.has(a.id)) || a.id.localeCompare(b.id));
      let previousOrder = -Infinity;
      for (const slide of liveOrder) {
        const displayOrder = Math.max(slide.displayOrder, previousOrder + 1);
        previousOrder = displayOrder;
        if (displayOrder !== slide.displayOrder) {
          await tx.slideDefinition.update({ where: { id: slide.id, chapterId },
            data: { displayOrder, updatedBy: authorization.actor.userId } });
          slide.displayOrder = displayOrder;
        }
      }
      const statsRestore = slides.some(slide => isStatsSlideKey(slide.slideKey) || isStatsSlideKey(index.rootFor(slide)?.slideKey ?? ''));
      if (statsRestore) {
        await updateChapterStatsArchive(tx, { ids: requestedIds, chapterId, actorRef: authorization.actor.userId,
          data: { isArchived: false, archiveBatchId: null, archivedAt: null, updatedBy: authorization.actor.userId },
          reauthorize: async () => {
            const live = await authorizeChapterAction(await auth(), chapterId, "ppt.edit");
            return live.ok && live.actor.userId === authorization.actor.userId;
          } });
      } else await tx.slideDefinition.updateMany({
        where: { id: { in: requestedIds }, chapterId, isArchived: true },
        // Historical enable flags overwritten by older code cannot be inferred.
        // Keep the stored value and all settings/mappings/assets.
        data: { isArchived: false, archiveBatchId: null, archivedAt: null, updatedBy: authorization.actor.userId },
      });
      const restored = await tx.slideDefinition.findMany({ where: { id: { in: requestedIds }, chapterId } });
      return NextResponse.json({ success: true, restoredSlideIds: requestedIds, count: requestedIds.length,
        data: restored.map(slide => ({ ...slide, ...copyDefinitionMetadata(slide, projected, index) })) });
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });

  } catch (error) {
    if (error instanceof StatsConfigError) return NextResponse.json({ code: error.code, error: error.code }, { status: error.status });
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2034') {
      return NextResponse.json({ code: 'RESTORE_CONFLICT', error: 'Slides changed during recovery. Refresh Deleted slides and retry.' }, { status: 409 });
    }
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: "Validation error", details: error.flatten() }, { status: 400 });
    }
    console.error("Error restoring slide definitions:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
