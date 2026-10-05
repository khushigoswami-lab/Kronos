import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { PPT_DECK_TYPES } from "@/lib/ppt/deck-type";
import { authorizePptChapterAction, pptAuthErrorResponse } from "@/lib/ppt/jobs/authorization";

type RouteParams = { params: Promise<{ chapterId: string }> };

const createSchema = z.object({
  name: z.string().trim().min(1).max(100),
  deckType: z.enum(PPT_DECK_TYPES).default("DEFAULT_MEETING_SEQUENCE"),
  orderedSlideDefinitionIds: z.array(z.string().uuid()).default([]),
  isDefault: z.boolean().optional(),
});

async function requirePptChapter(chapterId: string, capability: "ppt.read" | "ppt.edit") {
  const session = await auth();
  const authorization = await authorizePptChapterAction(session, chapterId, capability);
  if (!authorization.ok) return { error: pptAuthErrorResponse(authorization) };
  return { actor: authorization.actor };
}

async function ensureOwnedSlides(chapterId: string, ids: string[]): Promise<boolean> {
  const expected = [...new Set(ids)];
  if (expected.length === 0) return true;
  const slides = await prisma.slideDefinition.findMany({
    where: { id: { in: expected }, chapterId },
    select: { id: true },
  });
  return slides.length === expected.length;
}

export async function GET(_request: NextRequest, { params }: RouteParams) {
  try {
    const { chapterId } = await params;
    const gate = await requirePptChapter(chapterId, "ppt.read");
    if (gate.error) return gate.error;

    const data = await prisma.pptSequence.findMany({
      where: { chapterId },
      orderBy: [{ isDefault: "desc" }, { updatedAt: "desc" }],
    });
    return NextResponse.json({ data });
  } catch (error) {
    console.error("[GET ppt-sequences] failed:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

export async function POST(request: NextRequest, { params }: RouteParams) {
  try {
    const { chapterId } = await params;
    const gate = await requirePptChapter(chapterId, "ppt.edit");
    if (gate.error) return gate.error;

    const parsed = createSchema.safeParse(await request.json());
    if (!parsed.success) {
      return NextResponse.json({ error: "Validation error", details: parsed.error.flatten() }, { status: 400 });
    }
    if (!(await ensureOwnedSlides(chapterId, parsed.data.orderedSlideDefinitionIds))) {
      return NextResponse.json({ error: "Slide definition not found" }, { status: 404 });
    }

    const isDefault = parsed.data.isDefault === true;
    const createData = {
      chapterId,
      name: parsed.data.name,
      deckType: parsed.data.deckType,
      orderedSlideDefinitionIds: parsed.data.orderedSlideDefinitionIds,
      isDefault,
      createdBy: gate.actor.userId,
      updatedBy: gate.actor.userId,
    };
    // One default per chapter (partial unique index): clear the old default and
    // create the new one atomically.
    const created = isDefault
      ? await prisma.$transaction(async (tx) => {
          await tx.pptSequence.updateMany({
            where: { chapterId, isDefault: true },
            data: { isDefault: false },
          });
          return tx.pptSequence.create({ data: createData });
        })
      : await prisma.pptSequence.create({ data: createData });
    return NextResponse.json({ data: created }, { status: 201 });
  } catch (error) {
    console.error("[POST ppt-sequences] failed:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
