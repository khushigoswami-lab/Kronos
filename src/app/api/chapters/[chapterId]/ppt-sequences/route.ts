import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { userMayAccessChapterRoute } from "@/lib/chapter-api-access";
import { prisma } from "@/lib/prisma";
import { PPT_DECK_TYPES } from "@/lib/ppt/deck-type";

type RouteParams = { params: Promise<{ chapterId: string }> };

const createSchema = z.object({
  name: z.string().trim().min(1).max(100),
  deckType: z.enum(PPT_DECK_TYPES).default("DEFAULT_MEETING_SEQUENCE"),
  orderedSlideDefinitionIds: z.array(z.string().uuid()).default([]),
});

async function requirePptChapter(chapterId: string) {
  const session = await auth();
  if (!session?.user) {
    return { error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  }
  if (session.user.role !== "SUPER_ADMIN" && !(session.user.planKeys ?? []).includes("ppt")) {
    return {
      error: NextResponse.json(
        { error: "This chapter does not have the ppt plan." },
        { status: 403 },
      ),
    };
  }
  if (session.user.role === "CHAPTER_ADMIN" && !(await userMayAccessChapterRoute(session.user, chapterId))) {
    return { error: NextResponse.json({ error: "Forbidden" }, { status: 403 }) };
  }
  return { session };
}

export async function GET(_request: NextRequest, { params }: RouteParams) {
  try {
    const { chapterId } = await params;
    const gate = await requirePptChapter(chapterId);
    if (gate.error) return gate.error;

    const data = await prisma.pptSequence.findMany({
      where: { chapterId },
      orderBy: { updatedAt: "desc" },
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
    const gate = await requirePptChapter(chapterId);
    if (gate.error) return gate.error;

    const parsed = createSchema.safeParse(await request.json());
    if (!parsed.success) {
      return NextResponse.json({ error: "Validation error", details: parsed.error.flatten() }, { status: 400 });
    }

    const created = await prisma.pptSequence.create({
      data: {
        chapterId,
        name: parsed.data.name,
        deckType: parsed.data.deckType,
        orderedSlideDefinitionIds: parsed.data.orderedSlideDefinitionIds,
        createdBy: gate.session.user.id,
        updatedBy: gate.session.user.id,
      },
    });
    return NextResponse.json({ data: created }, { status: 201 });
  } catch (error) {
    console.error("[POST ppt-sequences] failed:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
