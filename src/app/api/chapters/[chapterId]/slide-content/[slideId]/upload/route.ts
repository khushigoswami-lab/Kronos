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
import { userMayAccessChapterRoute } from "@/lib/chapter-api-access";
import {
  validateUpload,
  validateUploadBytes,
  buildFilename,
  isSafePathSegment,
  shouldTranscodeUpload,
  shouldCompressUpload,
} from "@/lib/uploads/slide-content-upload";

const PPT_SERVICE_URL =
  process.env.PPT_SERVICE_URL ||
  (process.env.NODE_ENV === "production" ? "http://ppt-service:5051" : "http://127.0.0.1:5051");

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

    if (session.user.role !== "SUPER_ADMIN" && !(session.user.planKeys ?? []).includes("ppt")) {
      return NextResponse.json(
        { error: "This chapter does not have the ppt plan." },
        { status: 403 }
      );
    }

    if (
      session.user.role === "CHAPTER_ADMIN" &&
      !(await userMayAccessChapterRoute(session.user, chapterId))
    ) {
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

    // 2026-05-09: also inspect the body's magic bytes. MIME + extension
    // alone let a Mac AppleDouble sidecar (xattr resource fork) through
    // as "valid pptx" — a real Mac user uploaded one, the deck shipped
    // 299 bytes of `com.apple.quarantine` metadata as the linked .pptx,
    // and PowerPoint failed at hyperlink time with "found a problem with
    // content". Buffer the bytes once here so the magic check + later
    // writeFile share the same allocation.
    const bytes = Buffer.from(await file.arrayBuffer());
    const magicCheck = validateUploadBytes(bytes, validation.category);
    if (!magicCheck.ok) {
      return NextResponse.json({ error: magicCheck.error }, { status: magicCheck.status });
    }

    const filename = buildFilename({
      fieldKey,
      ext: validation.ext,
      uuid: randomUUID(),
    });

    const relDir = path.posix.join("uploads", "slide-content", chapterId, slideId);
    const uploadDir = path.join(process.cwd(), "public", "uploads", "slide-content", chapterId, slideId);
    await mkdir(uploadDir, { recursive: true });

    const filePath = path.join(uploadDir, filename);
    await writeFile(filePath, bytes);

    const fileUrl = `/${path.posix.join(relDir, filename)}`;

    // Post-upload server-side optimization. Both endpoints below mutate
    // the file in place ONLY when the result is smaller than the original
    // (atomic replace), so a failure or no-shrink outcome leaves the
    // original file intact and serviceable.
    //   - video → /transcode-video (ffmpeg H.264 CRF 23 + AAC 128k, 5 Mbps cap)
    //   - pptx  → /compress-pptx   (Pillow downsample images > 1920px, JPEG q85)
    let postProcessedSize: number | null = null;
    let didTranscode = false;
    let didCompress = false;

    if (shouldTranscodeUpload(validation.category)) {
      // C2 (2026-05-03): fire-and-forget. Sync transcode of large videos
      // (now up to 1 GB after the C21/N4 cap bump) blew past the 300s
      // route maxDuration and left files in a partial-replaced state,
      // breaking the slide-manager preview player. The Python
      // /transcode-video endpoint now returns 202 immediately and runs
      // ffmpeg in a daemon thread; the atomic os.replace() at the end
      // keeps the file URL valid throughout. didTranscode stays false in
      // the response — we don't know the outcome yet. Slide-manager UI
      // no longer relies on this flag.
      fetch(`${PPT_SERVICE_URL}/transcode-video`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ path: filePath }),
      }).catch((err) => console.warn(`Transcode call failed for ${filePath}:`, err));
    } else if (shouldCompressUpload(validation.category)) {
      try {
        const res = await fetch(`${PPT_SERVICE_URL}/compress-pptx`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ path: filePath }),
        });
        if (res.ok) {
          const body = (await res.json()) as { compressed?: boolean; new_size?: number };
          if (body.compressed && typeof body.new_size === "number") {
            postProcessedSize = body.new_size;
            didCompress = true;
          }
        } else {
          console.warn(`Compress-pptx call returned ${res.status} for ${filePath}`);
        }
      } catch (err) {
        console.warn(`Compress-pptx call failed for ${filePath}:`, err);
      }
    }

    // Re-stat the file so the response reports the actual size on disk
    // rather than the pre-compress upload size.
    const finalSize =
      postProcessedSize ?? (await stat(filePath).then((s) => s.size).catch(() => file.size));

    return NextResponse.json({
      fileUrl,
      filename,
      size: finalSize,
      originalSize: file.size,
      transcoded: didTranscode,
      compressed: didCompress,
    });
  } catch (error) {
    console.error("Error uploading slide-content file:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
