import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { userMayAccessChapterRoute } from "@/lib/chapter-api-access";
import { prisma } from "@/lib/prisma";
import { aggregateMeetingRegistrations } from "@/lib/meeting-registration/aggregation";
import { parseMeetingDate } from "@/lib/meeting-registration/next-meeting-date";

type RouteParams = { params: Promise<{ chapterId: string }> };

// GET /api/chapters/[chapterId]/meeting-registrations?meetingDate=YYYY-MM-DD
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
    if (!meetingDateParam || !/^\d{4}-\d{2}-\d{2}$/.test(meetingDateParam)) {
      return NextResponse.json(
        { error: "meetingDate is required (YYYY-MM-DD)" },
        { status: 400 },
      );
    }

    const meetingDate = parseMeetingDate(meetingDateParam);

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
