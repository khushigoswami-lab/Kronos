import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { userMayAccessChapterRoute } from "@/lib/chapter-api-access";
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
  showrunner2MemberId: null as string | null,
  showrunner3MemberId: null as string | null,
};

// ---------------------------------------------------------------------------
// Inline zod schema
// ---------------------------------------------------------------------------

const layoutDefaultsUpdateSchema = z.object({
  ltSeats: z.number().int().min(0).optional(),
  innerPerSide: z.number().int().min(0).optional(),
  middlePerSide: z.number().int().min(0).optional(),
  outerPerSide: z.number().int().min(0).optional(),
  showrunnerMemberId: z.string().uuid().nullable().optional(),
  showrunner2MemberId: z.string().uuid().nullable().optional(),
  showrunner3MemberId: z.string().uuid().nullable().optional(),
});

const SHOWRUNNER_INCLUDE = {
  showrunnerMember:  { select: { id: true, firstName: true, lastName: true } },
  showrunner2Member: { select: { id: true, firstName: true, lastName: true } },
  showrunner3Member: { select: { id: true, firstName: true, lastName: true } },
} as const;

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
      session.user.role !== "SUPER_ADMIN" && !(await userMayAccessChapterRoute(session.user, chapterId))
    ) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const row = await prisma.seatingLayoutDefaults.findUnique({
      where: { chapterId },
      include: SHOWRUNNER_INCLUDE,
    });

    if (!row) {
      return NextResponse.json({
        data: {
          ...LAYOUT_DEFAULTS,
          showrunnerMember: null,
          showrunner2Member: null,
          showrunner3Member: null,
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
      session.user.role !== "SUPER_ADMIN" && !(await userMayAccessChapterRoute(session.user, chapterId))
    ) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const body = await request.json();
    const parsed = layoutDefaultsUpdateSchema.parse(body);

    // Fetch existing row to preserve ring values not included in this request
    const existing = await prisma.seatingLayoutDefaults.findUnique({ where: { chapterId } });

    const data = {
      ltSeats: parsed.ltSeats ?? existing?.ltSeats ?? LAYOUT_DEFAULTS.ltSeats,
      innerPerSide: parsed.innerPerSide ?? existing?.innerPerSide ?? LAYOUT_DEFAULTS.innerPerSide,
      middlePerSide: parsed.middlePerSide ?? existing?.middlePerSide ?? LAYOUT_DEFAULTS.middlePerSide,
      outerPerSide: parsed.outerPerSide ?? existing?.outerPerSide ?? LAYOUT_DEFAULTS.outerPerSide,
      showrunnerMemberId:
        "showrunnerMemberId" in parsed
          ? (parsed.showrunnerMemberId ?? null)
          : (existing?.showrunnerMemberId ?? null),
      showrunner2MemberId:
        "showrunner2MemberId" in parsed
          ? (parsed.showrunner2MemberId ?? null)
          : (existing?.showrunner2MemberId ?? null),
      showrunner3MemberId:
        "showrunner3MemberId" in parsed
          ? (parsed.showrunner3MemberId ?? null)
          : (existing?.showrunner3MemberId ?? null),
    };

    const row = await prisma.seatingLayoutDefaults.upsert({
      where: { chapterId },
      create: { chapterId, ...data },
      update: data,
      include: SHOWRUNNER_INCLUDE,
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
