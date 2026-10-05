import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { PPT_DECK_TYPES } from "@/lib/ppt/deck-type";
import { authorizePptChapterAction, pptAuthErrorResponse } from "@/lib/ppt/jobs/authorization";

type RouteParams = { params: Promise<{ chapterId: string; sequenceId: string }> };

const patchSchema = z.object({
  name: z.string().trim().min(1).max(100).optional(),
  deckType: z.enum(PPT_DECK_TYPES).optional(),
  orderedSlideDefinitionIds: z.array(z.string().uuid()).optional(),
  isDefault: z.boolean().optional(),
});

async function ensureOwnedSlides(chapterId: string, ids: string[] | undefined): Promise<boolean> {
  if (ids === undefined) return true;
  const expected = [...new Set(ids)];
  if (expected.length === 0) return true;
  const slides = await prisma.slideDefinition.findMany({
    where: { id: { in: expected }, chapterId },
    select: { id: true },
  });
  return slides.length === expected.length;
}

export async function PATCH(request: NextRequest, { params }: RouteParams) {
  try {
    const session = await auth();
    const { chapterId, sequenceId } = await params;
    const authorization = await authorizePptChapterAction(session, chapterId, "ppt.edit");
    if (!authorization.ok) return pptAuthErrorResponse(authorization);

    const existing = await prisma.pptSequence.findFirst({ where: { id: sequenceId, chapterId } });
    if (!existing) {
      return NextResponse.json({ error: "Sequence not found" }, { status: 404 });
    }

    const parsed = patchSchema.safeParse(await request.json());
    if (!parsed.success) {
      return NextResponse.json({ error: "Validation error", details: parsed.error.flatten() }, { status: 400 });
    }
    if (!(await ensureOwnedSlides(chapterId, parsed.data.orderedSlideDefinitionIds))) {
      return NextResponse.json({ error: "Slide definition not found" }, { status: 404 });
    }

    const updateData = { ...parsed.data, updatedBy: authorization.actor.userId };
    // One default per chapter (partial unique index): clear the other defaults
    // and set this one atomically.
    const data = parsed.data.isDefault === true
      ? await prisma.$transaction(async (tx) => {
          await tx.pptSequence.updateMany({
            where: { chapterId, isDefault: true, NOT: { id: sequenceId } },
            data: { isDefault: false },
          });
          return tx.pptSequence.update({ where: { id: sequenceId }, data: updateData });
        })
      : await prisma.pptSequence.update({ where: { id: sequenceId }, data: updateData });
    return NextResponse.json({ data });
  } catch (error) {
    console.error("[PATCH ppt-sequences] failed:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

export async function DELETE(_request: NextRequest, { params }: RouteParams) {
  try {
    const session = await auth();
    const { chapterId, sequenceId } = await params;
    const authorization = await authorizePptChapterAction(session, chapterId, "ppt.edit");
    if (!authorization.ok) return pptAuthErrorResponse(authorization);

    const existing = await prisma.pptSequence.findFirst({ where: { id: sequenceId, chapterId } });
    if (!existing) {
      return NextResponse.json({ error: "Sequence not found" }, { status: 404 });
    }

    await prisma.pptSequence.delete({ where: { id: sequenceId } });
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("[DELETE ppt-sequences] failed:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
