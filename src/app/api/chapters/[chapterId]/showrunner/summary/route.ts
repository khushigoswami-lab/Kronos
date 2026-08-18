import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { resolveShowrunnerAccess } from "@/lib/showrunner/authorization";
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
    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const access = await resolveShowrunnerAccess(chapterId, session.user);
    if (!access.canView) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const data = await buildShowrunnerSummary(chapterId);
    return NextResponse.json({
      data,
      canManage: access.canManage,
      isPresident: access.isPresident,
    });
  } catch (error) {
    console.error("Error building showrunner summary:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
