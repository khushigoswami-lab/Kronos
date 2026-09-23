/**
 * Chapter audio track API
 * GET  /api/chapters/:chapterId/audio-tracks  — return the single Weekly track or null
 * POST /api/chapters/:chapterId/audio-tracks  — upload / replace Weekly track (multipart)
 */

import { NextRequest, NextResponse } from "next/server";
import { writeFile, mkdir, unlink } from "fs/promises";
import path from "path";
import { randomUUID } from "crypto";
import { auth } from "@/lib/auth";
import { userMayAccessChapterRoute } from "@/lib/chapter-api-access";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";

const ACCEPTED_MIMES = new Set([
  "audio/mpeg",
  "audio/mp4",
  "audio/wav",
  "audio/x-wav",
  "audio/wave",
  "audio/ogg",
  "audio/aac",
]);
const MAX_BYTES = 30 * 1024 * 1024; // 30 MB

const EXT_MAP: Record<string, string> = {
  "audio/mpeg": ".mp3",
  "audio/mp4": ".m4a",
  "audio/wav": ".wav",
  "audio/x-wav": ".wav",
  "audio/wave": ".wav",
  "audio/ogg": ".ogg",
  "audio/aac": ".aac",
};

function audioBaseDir(): string {
  return process.env.AUDIO_UPLOAD_DIR ?? path.join(process.cwd(), "uploads", "audio");
}

function streamUrl(chapterId: string, trackId: string): string {
  return `/api/chapters/${chapterId}/audio-tracks/${trackId}/stream`;
}

interface RouteParams {
  params: Promise<{ chapterId: string }>;
}

// GET /api/chapters/:chapterId/audio-tracks
export async function GET(_req: NextRequest, { params }: RouteParams) {
  try {
    const { chapterId } = await params;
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

    const track = await prisma.chapterAudioTrack.findUnique({
      where: { chapterId },
      select: {
        id: true,
        chapterId: true,
        filename: true,
        mimeType: true,
        sizeBytes: true,
        createdAt: true,
        updatedAt: true,
        // filePath omitted — server-internal
      },
    });

    if (!track) {
      return NextResponse.json(null);
    }

    return NextResponse.json({
      ...track,
      streamUrl: streamUrl(chapterId, track.id),
    });
  } catch (error) {
    console.error("GET audio-tracks error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

// POST /api/chapters/:chapterId/audio-tracks
export async function POST(request: NextRequest, { params }: RouteParams) {
  try {
    const { chapterId } = await params;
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

    const chapter = await prisma.chapter.findUnique({ where: { id: chapterId } });
    if (!chapter) {
      return NextResponse.json({ error: "Chapter not found" }, { status: 404 });
    }

    const formData = await request.formData();
    const file = formData.get("file");

    if (!(file instanceof File)) {
      return NextResponse.json({ error: "File is required" }, { status: 400 });
    }

    if (!ACCEPTED_MIMES.has(file.type)) {
      return NextResponse.json(
        { error: `Unsupported audio type: ${file.type}. Accepted: MP3, MP4, WAV, OGG, AAC` },
        { status: 415 },
      );
    }

    if (file.size > MAX_BYTES) {
      return NextResponse.json(
        { error: `File too large. Maximum size is 30 MB` },
        { status: 413 },
      );
    }

    const ext = EXT_MAP[file.type] ?? ".mp3";
    const uuid = randomUUID();
    const savedFilename = `${uuid}${ext}`;
    const uploadDir = path.join(audioBaseDir(), chapterId);
    await mkdir(uploadDir, { recursive: true });
    const filePath = path.join(uploadDir, savedFilename);

    const bytes = Buffer.from(await file.arrayBuffer());
    await writeFile(filePath, bytes);

    // Upsert — delete old file from disk if replacing
    const existing = await prisma.chapterAudioTrack.findUnique({ where: { chapterId } });
    if (existing) {
      await unlink(existing.filePath).catch(() => { /* already gone — ignore */ });
    }

    const track = await prisma.chapterAudioTrack.upsert({
      where: { chapterId },
      create: { chapterId, filename: file.name, filePath, mimeType: file.type, sizeBytes: file.size },
      update: { filename: file.name, filePath, mimeType: file.type, sizeBytes: file.size },
      select: { id: true, chapterId: true, filename: true, mimeType: true, sizeBytes: true, createdAt: true, updatedAt: true },
    });

    return NextResponse.json({
      ...track,
      streamUrl: streamUrl(chapterId, track.id),
    }, { status: 201 });
  } catch (error) {
    console.error("POST audio-tracks error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
