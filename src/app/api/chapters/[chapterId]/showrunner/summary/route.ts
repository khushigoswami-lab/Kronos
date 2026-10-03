import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { authorizeChapterAction } from "@/lib/authorization/chapter-action";
import { buildShowrunnerSummary } from "@/lib/showrunner/meeting-data";

type RouteParams = { params: Promise<{ chapterId: string }> };

// GET /api/chapters/:chapterId/showrunner/summary
// Aggregated meeting data for the Showrunner overview. Any member of the
// chapter may view; manage/approval flags are included so the UI can gate
// its controls (enforcement is re-checked on every mutation endpoint).
export async function GET(_request: NextRequest, { params }: RouteParams) {
  try {
    const session = await auth();
    const { chapterId } = await params;
    const authorization = await authorizeChapterAction(session, chapterId, "meeting.build.read");
    if (!authorization.ok) return authorization.response;

    const data = await buildShowrunnerSummary(chapterId);
    return NextResponse.json({
      data,
      canManage: authorization.actor.capabilities.includes("meeting.build.edit"),
      isPresident: authorization.actor.isPresident ?? false,
    });
  } catch (error) {
    console.error("Error building showrunner summary:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
