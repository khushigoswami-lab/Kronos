import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { authorizeChapterAction } from "@/lib/authorization/chapter-action";
import { archiveStaleInactiveMembers } from "@/lib/members/archive";

type RouteParams = { params: Promise<{ chapterId: string }> };

// POST /api/chapters/:chapterId/members/archive-stale - Archives inactive members dropped >= 30 days ago
export async function POST(request: NextRequest, { params }: RouteParams) {
  try {
    const session = await auth();
    const { chapterId } = await params;

    const authorization = await authorizeChapterAction(session, chapterId, "chapter.manage");
    if (!authorization.ok) return authorization.response;

    const { count } = await archiveStaleInactiveMembers({ chapterId });

    return NextResponse.json({
      success: true,
      message: `Archived ${count} inactive members older than 30 days`,
      archivedCount: count,
    });
  } catch (error) {
    console.error("Error archiving stale members:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
