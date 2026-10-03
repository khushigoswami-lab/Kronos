import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { parseCalendarDate } from "@/lib/dates/calendar-date";
import { resolvePresidentAccess } from "@/lib/president/authorization";
import { hasDesignation, ROLE_SLUGS } from "@/lib/authorization";
import { completeMeetingSchema } from "@/lib/validations/post-meeting";
import { distributePostMeetingReport } from "@/lib/reports/distribute-post-meeting";

type RouteParams = { params: Promise<{ chapterId: string }> };

// POST /api/chapters/[chapterId]/meetings/complete — President marks meeting complete
export async function POST(request: NextRequest, { params }: RouteParams) {
  try {
    const session = await auth();
    const { chapterId } = await params;

    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const canComplete = await hasDesignation(session.user, chapterId, ROLE_SLUGS.PRESIDENT);
    if (!canComplete) {
      return NextResponse.json(
        { error: "Forbidden: President or Chapter Admin access required" },
        { status: 403 },
      );
    }

    const body = await request.json().catch(() => null);
    const parsed = completeMeetingSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Validation failed", details: parsed.error.flatten() },
        { status: 400 },
      );
    }

    const meetingDate = parseCalendarDate(parsed.data.meetingDate);
    if (!meetingDate) {
      return NextResponse.json({ error: "Invalid meetingDate (YYYY-MM-DD)" }, { status: 400 });
    }
    const now = new Date();

    const completion = await prisma.meetingCompletion.upsert({
      where: {
        chapterId_meetingDate: { chapterId, meetingDate },
      },
      create: {
        chapterId,
        meetingDate,
        completedBy: session.user.id,
        completedAt: now,
        reportGeneratedAt: null,
      },
      update: {
        completedBy: session.user.id,
        completedAt: now,
      },
      select: {
        id: true,
        meetingDate: true,
        completedBy: true,
        completedAt: true,
        reportGeneratedAt: true,
      },
    });

    let reportGeneratedAt = completion.reportGeneratedAt;
    if (!reportGeneratedAt) {
      try {
        const distributed = await distributePostMeetingReport({
          chapterId,
          meetingDateIso: parsed.data.meetingDate,
          origin: request.nextUrl.origin,
        });
        reportGeneratedAt = distributed.reportGeneratedAt;
      } catch (error) {
        console.error("Auto-distribute after complete failed:", error);
      }
    }

    return NextResponse.json({
      data: {
        ...completion,
        reportGeneratedAt,
        meetingDate: parsed.data.meetingDate,
      },
    });
  } catch (error) {
    console.error("Error completing meeting:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
