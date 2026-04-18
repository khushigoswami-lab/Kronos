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
import { writeFile, mkdir } from "fs/promises";
import path from "path";
import { randomUUID } from "crypto";
import { auth } from "@/lib/auth";
import { validateUpload, buildFilename, isSafePathSegment } from "@/lib/uploads/slide-content-upload";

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

    return NextResponse.json({
      fileUrl,
      filename,
      size: file.size,
    });
  } catch (error) {
    console.error("Error uploading slide-content file:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
