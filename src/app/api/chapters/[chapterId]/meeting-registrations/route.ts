import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { authorizeChapterAction } from "@/lib/authorization/chapter-action";
import { prisma } from "@/lib/prisma";
import { aggregateMeetingRegistrations } from "@/lib/meeting-registration/aggregation";
import { parseCalendarDate } from "@/lib/dates/calendar-date";

type RouteParams = { params: Promise<{ chapterId: string }> };

// GET /api/chapters/[chapterId]/meeting-registrations?meetingDate=YYYY-MM-DD
export async function GET(request: NextRequest, { params }: RouteParams) {
  try {
    const session = await auth();
    const { chapterId } = await params;

    const authorization = await authorizeChapterAction(
      session,
      chapterId,
      "meeting.registration.read",
    );
    if (!authorization.ok) return authorization.response;

    const meetingDateParam = new URL(request.url).searchParams.get("meetingDate");
    const meetingDate = meetingDateParam ? parseCalendarDate(meetingDateParam) : null;
    if (!meetingDate) {
      return NextResponse.json(
        { error: "meetingDate is required (YYYY-MM-DD)" },
        { status: 400 },
      );
    }

    const [chapter, members, registrations] = await Promise.all([
      prisma.chapter.findUnique({
        where: { id: chapterId },
        select: { slug: true, name: true },
      }),
      prisma.member.findMany({
        where: { chapterId, status: "ACTIVE" },
        select: { id: true, firstName: true, lastName: true, company: true },
        orderBy: [{ firstName: "asc" }, { lastName: "asc" }],
      }),
      prisma.meetingRegistration.findMany({
        where: { chapterId, meetingDate },
        select: { memberId: true, response: true, submittedAt: true },
      }),
    ]);

    if (!chapter) {
      return NextResponse.json({ error: "Chapter not found" }, { status: 404 });
    }

    const { summary, members: memberRows } = aggregateMeetingRegistrations(
      members,
      registrations,
    );

    const publicFormUrl = `/meeting/${chapter.slug}?date=${meetingDateParam}`;

    return NextResponse.json({
      meetingDate: meetingDateParam,
      chapterName: chapter.name,
      publicFormUrl,
      summary,
      members: memberRows,
    });
  } catch (error) {
    console.error("Error fetching meeting registrations:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
