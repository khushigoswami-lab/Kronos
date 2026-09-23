import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { userMayAccessChapterRoute } from "@/lib/chapter-api-access";
import { prisma } from "@/lib/prisma";
import { PPT_DECK_TYPES } from "@/lib/ppt/deck-type";

type RouteParams = { params: Promise<{ chapterId: string; sequenceId: string }> };

const patchSchema = z.object({
  name: z.string().trim().min(1).max(100).optional(),
  deckType: z.enum(PPT_DECK_TYPES).optional(),
  orderedSlideDefinitionIds: z.array(z.string().uuid()).optional(),
});

export async function PATCH(request: NextRequest, { params }: RouteParams) {
  try {
    const session = await auth();
    const { chapterId, sequenceId } = await params;
    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    if (session.user.role !== "SUPER_ADMIN" && !(session.user.planKeys ?? []).includes("ppt")) {
      return NextResponse.json({ error: "This chapter does not have the ppt plan." }, { status: 403 });
    }
    if (
      session.user.role === "CHAPTER_ADMIN" &&
      !(await userMayAccessChapterRoute(session.user, chapterId))
    ) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const existing = await prisma.pptSequence.findFirst({ where: { id: sequenceId, chapterId } });
    if (!existing) {
      return NextResponse.json({ error: "Sequence not found" }, { status: 404 });
    }

    const parsed = patchSchema.safeParse(await request.json());
    if (!parsed.success) {
      return NextResponse.json({ error: "Validation error", details: parsed.error.flatten() }, { status: 400 });
    }

    const data = await prisma.pptSequence.update({
      where: { id: sequenceId },
      data: { ...parsed.data, updatedBy: session.user.id },
    });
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
    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    if (session.user.role !== "SUPER_ADMIN" && !(session.user.planKeys ?? []).includes("ppt")) {
      return NextResponse.json({ error: "This chapter does not have the ppt plan." }, { status: 403 });
    }
    if (
      session.user.role === "CHAPTER_ADMIN" &&
      !(await userMayAccessChapterRoute(session.user, chapterId))
    ) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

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
