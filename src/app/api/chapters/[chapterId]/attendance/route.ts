import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { userMayAccessChapterRoute } from "@/lib/chapter-api-access";
import { prisma } from "@/lib/prisma";
import { z } from "zod";
import { hasDesignation, ROLE_SLUGS } from "@/lib/authorization";

type RouteParams = { params: Promise<{ chapterId: string }> };

function parseMeetingDate(value: string): Date {
  const d = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(d.getTime())) throw new Error("Invalid date");
  return d;
}

// GET /api/chapters/[chapterId]/attendance?meetingDate=YYYY-MM-DD
export async function GET(request: NextRequest, { params }: RouteParams) {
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

    const meetingDateParam = new URL(request.url).searchParams.get("meetingDate");
    if (!meetingDateParam) {
      return NextResponse.json({ error: "meetingDate is required" }, { status: 400 });
    }

    const meetingDate = parseMeetingDate(meetingDateParam);

    const [members, records] = await Promise.all([
      prisma.member.findMany({
        where: { chapterId, status: "ACTIVE" },
        select: { id: true, firstName: true, lastName: true, company: true, phone: true },
        orderBy: [{ firstName: "asc" }, { lastName: "asc" }],
      }),
      prisma.attendanceRecord.findMany({
        where: { chapterId, meetingDate },
        select: { memberId: true, status: true },
      }),
    ]);

    const statusByMember = new Map(records.map((r) => [r.memberId, r.status]));

    const rows = members.map((m) => ({
      memberId: m.id,
      name: `${m.firstName} ${m.lastName}`.trim(),
      company: m.company,
      phone: m.phone,
      // Absence of a row means PRESENT (AttendanceRecord spec).
      status: statusByMember.get(m.id) ?? ("PRESENT" as const),
    }));

    const summary = {
      present: rows.filter((r) => r.status === "PRESENT").length,
      absent: rows.filter((r) => r.status === "ABSENT").length,
      substitute: rows.filter((r) => r.status === "SUB").length,
      total: rows.length,
    };

    return NextResponse.json({ meetingDate: meetingDateParam, summary, rows });
  } catch (error) {
    console.error("Error fetching attendance:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

const bulkUpdateSchema = z.object({
  meetingDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  updates: z.array(
    z.object({
      memberId: z.string().uuid(),
      status: z.enum(["PRESENT", "ABSENT", "SUB"]),
    }),
  ),
});

// PUT /api/chapters/[chapterId]/attendance — bulk attendance update
export async function PUT(request: NextRequest, { params }: RouteParams) {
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

    const canMark = await hasDesignation(session.user, chapterId, [
      ...ROLE_SLUGS.ATTENDANCE,
      ...ROLE_SLUGS.VP,
    ]);
    if (!canMark) {
      return NextResponse.json(
        { error: "Forbidden: Attendance Coordinator, VP, or Chapter Admin access required" },
        { status: 403 },
      );
    }

    const body = await request.json().catch(() => null);
    const parsed = bulkUpdateSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Validation failed", details: parsed.error.flatten() },
        { status: 400 },
      );
    }

    const meetingDate = parseMeetingDate(parsed.data.meetingDate);
    const memberIds = parsed.data.updates.map((u) => u.memberId);

    const validMembers = await prisma.member.count({
      where: { chapterId, id: { in: memberIds } },
    });
    if (validMembers !== memberIds.length) {
      return NextResponse.json({ error: "One or more members not found" }, { status: 400 });
    }

    await prisma.$transaction(async (tx) => {
      for (const update of parsed.data.updates) {
        if (update.status === "PRESENT") {
          await tx.attendanceRecord.deleteMany({
            where: { memberId: update.memberId, meetingDate },
          });
        } else {
          await tx.attendanceRecord.upsert({
            where: {
              memberId_meetingDate: {
                memberId: update.memberId,
                meetingDate,
              },
            },
            create: {
              chapterId,
              memberId: update.memberId,
              meetingDate,
              status: update.status,
              markedByUserId: session.user!.id,
            },
            update: {
              status: update.status,
              markedByUserId: session.user!.id,
            },
          });
        }
      }
    });

    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("Error updating attendance:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
