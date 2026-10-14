import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { resolveChapterByToken } from "@/lib/public-token";
import { requirePublicPin } from "@/lib/public-pin";
import { findEffectiveRtLock } from "@/lib/bni-automation/rt-lock";
import { getNextMeetingDate } from "@/lib/meeting-registration/next-meeting-date";
import { computeScheduledLockTime } from "@/lib/rnt-public";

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

    const pinBlock = await requirePublicPin(req, chapter);
    if (pinBlock) return pinBlock;

    const nextMeetingDate = getNextMeetingDate(chapter.meetingDay);
    const lock = await findEffectiveRtLock(prisma, chapter.id, nextMeetingDate);
    const { scheduledIso, formatted } = computeScheduledLockTime(
      nextMeetingDate,
      chapter,
    );

    return NextResponse.json({
      chapterName: chapter.name,
      chapterSlug: chapter.slug,
      meetingDate: nextMeetingDate,
      isLocked: Boolean(lock),
      lockedAt: lock?.completedAt?.toISOString() ?? null,
      scheduledLockIso: scheduledIso,
      scheduledLockFormatted: formatted,
    });
  } catch (err) {
    console.error("[GET /api/public/[token]/rnt/status] failed:", err);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}
