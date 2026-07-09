import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

type RouteParams = { params: Promise<{ chapterId: string }> };

// ---------------------------------------------------------------------------
// Default values — returned when no DB row exists yet for the chapter
// ---------------------------------------------------------------------------

const LAYOUT_DEFAULTS = {
  ltSeats: 3,
  innerPerSide: 26,
  middlePerSide: 0,
  outerPerSide: 27,
  showrunnerMemberId: null as string | null,
};

// ---------------------------------------------------------------------------
// Inline zod schema (Task 2.5 — kept inline per parallel-task instructions;
// merge integration step will unify with src/lib/validations/seating.ts)
// ---------------------------------------------------------------------------

const layoutDefaultsUpdateSchema = z.object({
  ltSeats: z.number().int().min(0).optional(),
  innerPerSide: z.number().int().min(0).optional(),
  middlePerSide: z.number().int().min(0).optional(),
  outerPerSide: z.number().int().min(0).optional(),
  showrunnerMemberId: z.string().uuid().nullable().optional(),
});

// ---------------------------------------------------------------------------
// GET /api/chapters/:chapterId/seating/layout-defaults
// ---------------------------------------------------------------------------

export async function GET(_request: NextRequest, { params }: RouteParams) {
  try {
    const session = await auth();
    const { chapterId } = await params;

    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    if (session.user.role !== "SUPER_ADMIN" && !(session.user.planKeys ?? []).includes("ppt")) {
      return NextResponse.json(
        { error: "This chapter does not have the ppt plan." },
        { status: 403 }
      );
    }

    if (
      session.user.role !== "SUPER_ADMIN" &&
      session.user.chapterId !== chapterId
    ) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const row = await prisma.seatingLayoutDefaults.findUnique({
      where: { chapterId },
      include: {
        showrunnerMember: {
          select: { id: true, firstName: true, lastName: true },
        },
      },
    });

    if (!row) {
      // No row exists yet — return hardcoded defaults
      return NextResponse.json({
        data: {
          ...LAYOUT_DEFAULTS,
          showrunnerMember: null,
        },
      });
    }

    return NextResponse.json({ data: row });
  } catch (error) {
    console.error("Error fetching seating layout defaults:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

// ---------------------------------------------------------------------------
// PUT /api/chapters/:chapterId/seating/layout-defaults
// ---------------------------------------------------------------------------

export async function PUT(request: NextRequest, { params }: RouteParams) {
  try {
    const session = await auth();
    const { chapterId } = await params;

    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    if (session.user.role !== "SUPER_ADMIN" && !(session.user.planKeys ?? []).includes("ppt")) {
      return NextResponse.json(
        { error: "This chapter does not have the ppt plan." },
        { status: 403 }
      );
    }

    if (
      session.user.role !== "SUPER_ADMIN" &&
      session.user.chapterId !== chapterId
    ) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const body = await request.json();
    const parsed = layoutDefaultsUpdateSchema.parse(body);

    // Build the data payload — merge provided fields over defaults
    const data = {
      ltSeats: parsed.ltSeats ?? LAYOUT_DEFAULTS.ltSeats,
      innerPerSide: parsed.innerPerSide ?? LAYOUT_DEFAULTS.innerPerSide,
      middlePerSide: parsed.middlePerSide ?? LAYOUT_DEFAULTS.middlePerSide,
      outerPerSide: parsed.outerPerSide ?? LAYOUT_DEFAULTS.outerPerSide,
      showrunnerMemberId:
        "showrunnerMemberId" in parsed
          ? (parsed.showrunnerMemberId ?? null)
          : LAYOUT_DEFAULTS.showrunnerMemberId,
    };

    const row = await prisma.seatingLayoutDefaults.upsert({
      where: { chapterId },
      create: { chapterId, ...data },
      update: data,
      include: {
        showrunnerMember: {
          select: { id: true, firstName: true, lastName: true },
        },
      },
    });

    return NextResponse.json({ data: row });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { error: "Validation error", details: error.flatten() },
        { status: 400 },
      );
    }
    console.error("Error updating seating layout defaults:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
