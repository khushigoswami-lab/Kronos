import { NextRequest, NextResponse } from "next/server";
import { resolveChapterByToken } from "@/lib/public-token";
import { requirePublicPin } from "@/lib/public-pin";
import { loadPublicRntLock } from "@/lib/rnt-public";

export const runtime = "nodejs";

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ token: string }> },
) {
  try {
    const { token } = await params;
    const chapter = await resolveChapterByToken(token);
    if (!chapter) {
      return NextResponse.json({ error: "Chapter not found" }, { status: 404 });
    }

    const pinBlock = await requirePublicPin(req, chapter, { requireConfiguredPin: true });
    if (pinBlock) return pinBlock;

    const { meetingDate: nextMeetingDate, lock, scheduledIso, formatted } = await loadPublicRntLock(chapter);

    return NextResponse.json({
      chapterName: chapter.name,
      chapterSlug: chapter.slug,
      meetingDate: nextMeetingDate,
      isLocked: Boolean(lock),
      lockedAt: lock?.completedAt?.toISOString() ?? null,
      scheduledLockIso: scheduledIso,
      scheduledLockFormatted: formatted,
    });
  } catch {
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}
