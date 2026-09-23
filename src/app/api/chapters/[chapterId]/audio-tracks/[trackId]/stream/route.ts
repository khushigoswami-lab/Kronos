/**
 * Audio track streaming endpoint
 * GET /api/chapters/:chapterId/audio-tracks/:trackId/stream
 *
 * Auth-gated: CHAPTER_ADMIN for this chapter, or SUPER_ADMIN.
 * Used by the HTML5 <audio> player in the admin Meeting Audio tab.
 */

import { NextRequest, NextResponse } from "next/server";
import { createReadStream, statSync } from "fs";
import { auth } from "@/lib/auth";
import { userMayAccessChapterRoute } from "@/lib/chapter-api-access";
import { prisma } from "@/lib/prisma";
import { Readable } from "stream";

export const runtime = "nodejs";

interface RouteParams {
  params: Promise<{ chapterId: string; trackId: string }>;
}

export async function GET(_req: NextRequest, { params }: RouteParams) {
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

    let fileSize: number;
    try {
      fileSize = statSync(track.filePath).size;
    } catch {
      return NextResponse.json({ error: "Audio file not found on server" }, { status: 404 });
    }

    const nodeStream = createReadStream(track.filePath);
    const webStream = Readable.toWeb(nodeStream) as ReadableStream;

    return new NextResponse(webStream, {
      status: 200,
      headers: {
        "Content-Type": track.mimeType,
        "Content-Length": String(fileSize),
        "Accept-Ranges": "bytes",
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    console.error("GET audio-track stream error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
