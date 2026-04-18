/**
 * Slide-content file upload API
 * POST /api/chapters/:chapterId/slide-content/:slideId/upload
 *
 * Multipart form fields:
 *   file       (required) — binary
 *   fieldKey   (optional, default "asset") — must match ^[a-zA-Z0-9_-]+$
 *
 * Validation lives in src/lib/uploads/slide-content-upload.mjs (pure, unit-tested).
 * This handler is a thin I/O wrapper: auth → validate → write → respond.
 */

import { NextRequest, NextResponse } from "next/server";
import { writeFile, mkdir, stat } from "fs/promises";
import path from "path";
import { randomUUID } from "crypto";
import { auth } from "@/lib/auth";
import {
  validateUpload,
  buildFilename,
  isSafePathSegment,
  shouldTranscodeUpload,
} from "@/lib/uploads/slide-content-upload";

const PPT_SERVICE_URL = process.env.PPT_SERVICE_URL || "http://127.0.0.1:5051";

// Allow large .pptx streams to finish; default route duration on some runtimes
// would otherwise cut off a 250 MB multipart upload mid-transfer.
export const runtime = "nodejs";
export const maxDuration = 300;

interface RouteParams {
  params: Promise<{ chapterId: string; slideId: string }>;
}

export async function POST(request: NextRequest, { params }: RouteParams) {
  try {
    const session = await auth();
    const { chapterId, slideId } = await params;

    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    if (session.user.role === "CHAPTER_ADMIN" && session.user.chapterId !== chapterId) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    if (!isSafePathSegment(chapterId) || !isSafePathSegment(slideId)) {
      return NextResponse.json({ error: "Invalid path segment" }, { status: 400 });
    }

    const formData = await request.formData();
    const file = formData.get("file");
    const fieldKeyRaw = formData.get("fieldKey");
    const fieldKey = typeof fieldKeyRaw === "string" && fieldKeyRaw.length > 0 ? fieldKeyRaw : "asset";

    if (!(file instanceof File)) {
      return NextResponse.json({ error: "File is required" }, { status: 400 });
    }

    const validation = validateUpload({
      mime: file.type,
      size: file.size,
      fileName: file.name,
      fieldKey,
    });

    if (!validation.ok) {
      return NextResponse.json({ error: validation.error }, { status: validation.status });
    }

    const filename = buildFilename({
      fieldKey,
      ext: validation.ext,
      uuid: randomUUID(),
    });

    const relDir = path.posix.join("uploads", "slide-content", chapterId, slideId);
    const uploadDir = path.join(process.cwd(), "public", "uploads", "slide-content", chapterId, slideId);
    await mkdir(uploadDir, { recursive: true });

    const bytes = await file.arrayBuffer();
    const filePath = path.join(uploadDir, filename);
    await writeFile(filePath, Buffer.from(bytes));

    const fileUrl = `/${path.posix.join(relDir, filename)}`;

    // Re-encode raw camera/export videos so a 60-second 1080p clip doesn't
    // ship as a 500 MB attachment. ppt-service has ffmpeg via imageio_ffmpeg
    // and shares the slide-content named volume with this app, so it can
    // overwrite the file in-place at the same path. Failures don't block
    // the upload — the original is still served.
    let transcodedSize: number | null = null;
    if (shouldTranscodeUpload(validation.category)) {
      try {
        const res = await fetch(`${PPT_SERVICE_URL}/transcode-video`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ path: filePath }),
        });
        if (res.ok) {
          const body = (await res.json()) as { transcoded?: boolean; new_size?: number };
          if (body.transcoded && typeof body.new_size === "number") {
            transcodedSize = body.new_size;
          }
        } else {
          console.warn(`Transcode call returned ${res.status} for ${filePath}`);
        }
      } catch (err) {
        console.warn(`Transcode call failed for ${filePath}:`, err);
      }
    }

    // Re-stat the file so the response reports the actual size on disk
    // rather than the pre-transcode upload size.
    const finalSize =
      transcodedSize ?? (await stat(filePath).then((s) => s.size).catch(() => file.size));

    return NextResponse.json({
      fileUrl,
      filename,
      size: finalSize,
      originalSize: file.size,
      transcoded: transcodedSize !== null,
    });
  } catch (error) {
    console.error("Error uploading slide-content file:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
