import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { authorizeChapterAction } from "@/lib/authorization/chapter-action";
import {
  ChapterMemberNotFoundError,
  requireActiveChapterMembers,
} from "@/lib/authorization/member-ownership";
import { prisma } from "@/lib/prisma";
import { lockSeatingChapter, SeatingError } from "@/lib/seating/draft-store";
import { buildColumnOrder } from "@/lib/seating/seat-layout";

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

    const authorization = await authorizeChapterAction(session, chapterId, "seating.edit");
    if (!authorization.ok) return authorization.response;

    if (session?.user?.role !== "SUPER_ADMIN" && !(session?.user?.planKeys ?? []).includes("ppt")) {
      return NextResponse.json(
        { error: "This chapter does not have the ppt plan." },
        { status: 403 }
      );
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

    const authorization = await authorizeChapterAction(session, chapterId, "seating.edit");
    if (!authorization.ok) return authorization.response;

    if (session?.user?.role !== "SUPER_ADMIN" && !(session?.user?.planKeys ?? []).includes("ppt")) {
      return NextResponse.json(
        { error: "This chapter does not have the ppt plan." },
        { status: 403 }
      );
    }

    const body = await request.json();
    const parsed = layoutDefaultsUpdateSchema.parse(body);
    const referencedMemberIds = [
      parsed.showrunnerMemberId,
      parsed.showrunner2MemberId,
      parsed.showrunner3MemberId,
    ].filter((memberId): memberId is string => typeof memberId === "string");

    const row = await prisma.$transaction(async (tx) => {
      await requireActiveChapterMembers(tx, chapterId, referencedMemberIds);
      await lockSeatingChapter(tx, chapterId);
      // Read geometry under the same lock used by save/import/shuffle/publish.
      const existing = await tx.seatingLayoutDefaults.findUnique({ where: { chapterId } });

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

      const orders = await tx.seatingOrder.findMany({
        where: { chapterId, status: { in: ["DRAFT", "PUBLISHED"] } },
        orderBy: [{ publishedAt: "desc" }, { createdAt: "desc" }],
        select: { id: true, status: true, updatedAt: true,
          assignments: { select: { seatNumber: true, memberId: true, assignmentType: true } } },
      });
      const validSeats = new Set(Object.values(buildColumnOrder(data)).flat());
      const checked = new Set<string>();
      for (const order of orders) {
        if (checked.has(order.status)) continue;
        checked.add(order.status);
        const hidden = order.assignments.find((assignment) =>
          (assignment.memberId || assignment.assignmentType === "ROLE_LOCKED") && !validSeats.has(assignment.seatNumber));
        if (hidden) throw new SeatingError(400, `The layout would hide occupied seat ${hidden.seatNumber} in the current ${order.status.toLowerCase()} order. Move that member before reducing capacity.`);
      }
      const geometryChanged = ["ltSeats", "innerPerSide", "middlePerSide", "outerPerSide"].some((key) =>
        data[key as keyof typeof data] !== (existing ?? LAYOUT_DEFAULTS)[key as keyof typeof LAYOUT_DEFAULTS]);
      if (geometryChanged) {
        const nextVersion = new Date(Math.max(Date.now(), ...orders.filter((order) => order.status === "DRAFT").map((order) => order.updatedAt.getTime() + 1)));
        await tx.seatingOrder.updateMany({ where: { chapterId, status: "DRAFT" }, data: { updatedAt: nextVersion } });
      }
      return tx.seatingLayoutDefaults.upsert({
        where: { chapterId },
        create: { chapterId, ...data },
        update: data,
        include: SHOWRUNNER_INCLUDE,
      });

      });
      return NextResponse.json({ data: row });
    } catch (error) {
      if (error instanceof ChapterMemberNotFoundError) {
        return NextResponse.json({ error: "Member not found" }, { status: 404 });
      }
      if (error instanceof SeatingError) return NextResponse.json({ error: error.message }, { status: error.status });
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
