import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { userMayAccessChapterRoute } from "@/lib/chapter-api-access";
import { prisma } from "@/lib/prisma";
import { z } from "zod";

type RouteParams = { params: Promise<{ chapterId: string }> };

const patchSchedulingSchema = z.object({
  slipCutoffDayOffset: z.number().int().min(-7).max(0).optional(),
  slipCutoffTimeOfDay: z
    .string()
    .regex(/^([01]\d|2[0-3]):[0-5]\d$/)
    .optional(),
});

// GET /api/chapters/:chapterId/scheduling
// Returns the slip-cutoff fields used by the worker to decide when to stop
// importing slips for the current meeting cycle.
export async function GET(_request: NextRequest, { params }: RouteParams) {
  try {
    const session = await auth();
    const { chapterId } = await params;

    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    if (
      session.user.role !== "SUPER_ADMIN" && !(await userMayAccessChapterRoute(session.user, chapterId))
    ) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const chapter = await prisma.chapter.findUnique({
      where: { id: chapterId },
      select: {
        slipCutoffDayOffset: true,
        slipCutoffTimeOfDay: true,
      },
    });

    if (!chapter) {
      return NextResponse.json({ error: "Chapter not found" }, { status: 404 });
    }

    return NextResponse.json({
      data: {
        slipCutoffDayOffset: chapter.slipCutoffDayOffset,
        slipCutoffTimeOfDay: chapter.slipCutoffTimeOfDay,
      },
    });
  } catch (error) {
    console.error("Error fetching chapter scheduling:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 },
    );
  }
}

// PATCH /api/chapters/:chapterId/scheduling
// Updates the slip-cutoff fields. Both fields are optional; only provided
// fields are written.
export async function PATCH(request: NextRequest, { params }: RouteParams) {
  try {
    const session = await auth();
    const { chapterId } = await params;

    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    if (
      session.user.role !== "SUPER_ADMIN" && !(await userMayAccessChapterRoute(session.user, chapterId))
    ) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const body = await request.json();
    const parsed = patchSchedulingSchema.parse(body);

    const existing = await prisma.chapter.findUnique({
      where: { id: chapterId },
      select: { id: true },
    });

    if (!existing) {
      return NextResponse.json({ error: "Chapter not found" }, { status: 404 });
    }

    const updateData: {
      slipCutoffDayOffset?: number;
      slipCutoffTimeOfDay?: string;
    } = {};
    if (parsed.slipCutoffDayOffset !== undefined) {
      updateData.slipCutoffDayOffset = parsed.slipCutoffDayOffset;
    }
    if (parsed.slipCutoffTimeOfDay !== undefined) {
      updateData.slipCutoffTimeOfDay = parsed.slipCutoffTimeOfDay;
    }

    const updated = await prisma.chapter.update({
      where: { id: chapterId },
      data: updateData,
      select: {
        slipCutoffDayOffset: true,
        slipCutoffTimeOfDay: true,
      },
    });

    return NextResponse.json({
      data: {
        slipCutoffDayOffset: updated.slipCutoffDayOffset,
        slipCutoffTimeOfDay: updated.slipCutoffTimeOfDay,
      },
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { error: "Validation error", details: error.flatten() },
        { status: 400 },
      );
    }
    console.error("Error updating chapter scheduling:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 },
    );
  }
}
