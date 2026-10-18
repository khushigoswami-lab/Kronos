import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { authorizeChapterAction } from "@/lib/authorization/chapter-action";
import { prisma } from "@/lib/prisma";
import { z } from "zod";
import { Prisma } from "@prisma/client";
import { SLIDE_SECTIONS } from "@/lib/ppt-slides";
import { computeLayoutRevision } from "@/lib/slide-manager/layout-revision";

interface RouteParams {
  params: Promise<{ chapterId: string }>;
}

const reorderSchema = z.object({
  orderedIds: z.array(z.string().min(1)),
  expectedRevision: z.string().optional(),
});

async function readRevision(tx: Prisma.TransactionClient, chapterId: string) {
  const chapter = await tx.chapter.findUnique({ where: { id: chapterId }, select: { settings: true } });
  const slides = await tx.slideDefinition.findMany({ where: { chapterId, isArchived: false },
    select: { id: true, displayOrder: true, isEnabled: true, section: true } });
  const settings = chapter?.settings;
  const configured = settings && typeof settings === "object" && !Array.isArray(settings) ? settings.slideSections : null;
  const sections = Array.isArray(configured) && configured.length > 0 && configured.every(s => typeof s === "string") ? configured as string[] : [...SLIDE_SECTIONS];
  return computeLayoutRevision(slides, sections.map((name, order) => ({ id: name, name, order })));
}
const stale = (currentRevision: string) => NextResponse.json({ code: "STALE_LAYOUT", currentRevision }, { status: 409 });

// PUT /api/chapters/:chapterId/slide-definitions/reorder
export async function PUT(request: NextRequest, { params }: RouteParams) {
  const { chapterId } = await params;
  let hasExpectedRevision = false;
  try {
    const authorization = await authorizeChapterAction(await auth(), chapterId, "ppt.edit");
    if (!authorization.ok) return authorization.response;

    const body = await request.json();
    const { orderedIds, expectedRevision } = reorderSchema.parse(body);
    hasExpectedRevision = expectedRevision !== undefined;

    if (new Set(orderedIds).size !== orderedIds.length) {
      return NextResponse.json(
        { error: "Slide IDs must be unique" },
        { status: 400 }
      );
    }

    return await prisma.$transaction(async tx => {
      // Share the order namespace with archive/restore/clone. Read membership
      // only after acquiring their chapter lock, within the same snapshot/write.
      await tx.$queryRaw(Prisma.sql`SELECT "id" FROM "Chapter" WHERE "id" = ${chapterId} FOR UPDATE`);
      const definitions = await tx.slideDefinition.findMany({
        where: { chapterId }, select: { id: true, isArchived: true },
      });
      const byId = new Map(definitions.map(slide => [slide.id, slide]));
      if (orderedIds.some(id => !byId.has(id))) {
        return NextResponse.json(
          { error: "One or more slide IDs do not belong to this chapter" }, { status: 400 }
        );
      }
      // Optional for legacy callers, mandatory when supplied. Compare only
      // after the shared lock so identical-membership stale orders cannot win.
      if (expectedRevision !== undefined) {
        const currentRevision = await readRevision(tx, chapterId);
        if (expectedRevision !== currentRevision) return stale(currentRevision);
      }
      // Slide Manager submits every live row, including disabled slides.
      // A restored/created row omitted by a stale draft must never retain a
      // position that the draft would reuse. Archives keep their saved order.
      if (orderedIds.some(id => byId.get(id)!.isArchived) ||
          orderedIds.length !== definitions.filter(slide => !slide.isArchived).length) {
        return NextResponse.json({ code: "SLIDE_ORDER_CHANGED",
          error: "The slide list changed. Reload slides and retry the reorder." }, { status: 409 });
      }
      for (const [index, id] of orderedIds.entries()) {
        // R11 / M34: record who changed the row's display order.
        await tx.slideDefinition.updateMany({
          where: { id, chapterId, isArchived: false },
          data: { displayOrder: index + 1, updatedBy: authorization.actor.userId },
        });
      }
      return NextResponse.json({ success: true });
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError &&
        (error.code === "P2034" || (error.code === "P2010" && ["40001", "40P01"].includes(String(error.meta?.code))))) {
      if (hasExpectedRevision) {
        return stale(await prisma.$transaction(tx => readRevision(tx, chapterId), {
          isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead,
        }));
      }
      return NextResponse.json({ code: "SLIDE_ORDER_CHANGED",
        error: "Slides changed during reordering. Reload slides and retry the reorder." }, { status: 409 });
    }
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: "Validation error", details: error.flatten() }, { status: 400 });
    }
    console.error("Error reordering slide definitions:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
