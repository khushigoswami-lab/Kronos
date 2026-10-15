import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { authorizeChapterAction } from "@/lib/authorization/chapter-action";
import { prisma } from "@/lib/prisma";
import { z } from "zod";
import { Prisma } from "@prisma/client";

interface RouteParams {
  params: Promise<{ chapterId: string }>;
}

const reorderSchema = z.object({
  orderedIds: z.array(z.string().min(1)),
});

// PUT /api/chapters/:chapterId/slide-definitions/reorder
export async function PUT(request: NextRequest, { params }: RouteParams) {
  try {
    const { chapterId } = await params;
    const authorization = await authorizeChapterAction(await auth(), chapterId, "ppt.edit");
    if (!authorization.ok) return authorization.response;

    const body = await request.json();
    const { orderedIds } = reorderSchema.parse(body);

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
