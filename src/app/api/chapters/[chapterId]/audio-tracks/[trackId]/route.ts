/**
 * Chapter audio track (by ID)
 * DELETE /api/chapters/:chapterId/audio-tracks/:trackId
 */

import { NextRequest, NextResponse } from "next/server";
import { unlink } from "fs/promises";
import { auth } from "@/lib/auth";
import { userMayAccessChapterRoute } from "@/lib/chapter-api-access";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";

interface RouteParams {
  params: Promise<{ chapterId: string; trackId: string }>;
}

export async function DELETE(_req: NextRequest, { params }: RouteParams) {
  try {
    const { chapterId, trackId } = await params;
    const session = await auth();

    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    if (
      session.user.role === "CHAPTER_ADMIN" &&
      !(await userMayAccessChapterRoute(session.user, chapterId))
    ) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const track = await prisma.chapterAudioTrack.findFirst({
      where: { id: trackId, chapterId },
    });

    if (!track) {
      return NextResponse.json({ error: "Track not found" }, { status: 404 });
    }

    await unlink(track.filePath).catch(() => { /* already gone — ignore */ });
    await prisma.chapterAudioTrack.delete({ where: { id: trackId } });

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("DELETE audio-track error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
