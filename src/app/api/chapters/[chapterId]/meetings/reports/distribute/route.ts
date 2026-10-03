import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { authorizeChapterAction } from "@/lib/authorization/chapter-action";
import { completeMeetingSchema } from "@/lib/validations/post-meeting";
import {
  DistributeError,
  distributePostMeetingReport,
} from "@/lib/reports/distribute-post-meeting";

type RouteParams = { params: Promise<{ chapterId: string }> };

// POST /api/chapters/[chapterId]/meetings/reports/distribute
export async function POST(request: NextRequest, { params }: RouteParams) {
  try {
    const session = await auth();
    const { chapterId } = await params;

    const access = await authorizeChapterAction(session, chapterId, "meeting.report.read");
    if (!access.ok) return access.response;
    if (access.actor.reportCanManage !== true) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const body = await request.json().catch(() => null);
    const parsed = completeMeetingSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Validation failed", details: parsed.error.flatten() },
        { status: 400 },
      );
    }

    const result = await distributePostMeetingReport({
      chapterId,
      meetingDateIso: parsed.data.meetingDate,
      origin: request.nextUrl.origin,
    });

    return NextResponse.json({
      sentTo: result.sentTo,
      reportGeneratedAt: result.reportGeneratedAt?.toISOString() ?? null,
      resent: result.resent,
      whatsappSent: result.whatsappSent,
    });
  } catch (error) {
    if (error instanceof DistributeError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error("Error distributing post-meeting report:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
