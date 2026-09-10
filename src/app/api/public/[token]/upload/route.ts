import path from "path";
import { stat } from "fs/promises";
import { NextRequest, NextResponse } from "next/server";
import { resolveChapterByToken } from "@/lib/public-token";
import { prisma } from "@/lib/prisma";
import { saveFile, validateFile, FileCategory } from "@/lib/upload";

const UPLOAD_DIR = process.env.UPLOAD_DIR || "./uploads";
const PPT_SERVICE_URL =
  process.env.PPT_SERVICE_URL ||
  (process.env.NODE_ENV === "production" ? "http://ppt-service:5051" : "http://127.0.0.1:5051");

// Allow large video uploads (matched to MAX_SIZES.video = 1 GB) to finish
// before being shrunk by /transcode-video. Default route timeout would
// otherwise cut off a multi-hundred-MB multipart upload mid-transfer.
// (C21/N4: bumped from 600 MB to 1 GB in src/lib/upload.ts to match the
// slide-content-upload.mjs VIDEO_MAX_BYTES cap.)
export const runtime = "nodejs";
export const maxDuration = 300;

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ token: string }> }
) {
  const { token } = await params;
  const chapter = await resolveChapterByToken(token);
  if (!chapter) {
    return NextResponse.json({ error: "Invalid token" }, { status: 404 });
  }

  const formData = await request.formData();
  const file = formData.get("file") as File | null;
  const memberId = formData.get("memberId") as string | null;
  const category = formData.get("category") as FileCategory | null;
  const index = formData.get("index") as string | null;

  if (!file || !memberId || !category) {
    return NextResponse.json(
      { error: "file, memberId, and category are required" },
      { status: 400 }
    );
  }

  // Verify member belongs to this chapter
  const member = await prisma.member.findFirst({
    where: { id: memberId, chapterId: chapter.id, status: "ACTIVE" },
  });

  if (!member) {
    return NextResponse.json({ error: "Member not found" }, { status: 404 });
  }

  // Validate file
  const validationError = validateFile(file, category);
  if (validationError) {
    return NextResponse.json({ error: validationError }, { status: 400 });
  }

  const url = await saveFile(
    file, chapter.id, memberId, category,
    index ? parseInt(index, 10) : undefined
  );

  // Public-profile videos go through the same shrink pipeline as the
  // slide-content uploads. ppt-service has the uploads_data volume mounted
  // at /app/uploads (the PROFILE_UPLOADS_ROOT path-safety branch added in
  // the same MR), so the absolute path passed here resolves correctly on
  // the python side. Failures don't block the upload — original is still
  // served; we just won't have transcoded.
  let transcoded = false;
  let finalSize: number | null = null;
  if (category === "video") {
    const absPath = path.join(
      process.cwd(),
      UPLOAD_DIR.startsWith("./") ? UPLOAD_DIR.slice(2) : UPLOAD_DIR.replace(/^\//, ""),
      url.replace(/^\/uploads\//, ""),
    );
    // In prod, UPLOAD_DIR is an absolute path (/app/uploads). The join
    // above misbehaves for absolute paths — recompute:
    const finalAbs = path.isAbsolute(UPLOAD_DIR)
      ? path.join(UPLOAD_DIR, url.replace(/^\/uploads\//, ""))
      : absPath;
    try {
      const res = await fetch(`${PPT_SERVICE_URL}/transcode-video`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ path: finalAbs }),
      });
      if (res.ok) {
        const body = (await res.json()) as { transcoded?: boolean; new_size?: number };
        if (body.transcoded && typeof body.new_size === "number") {
          transcoded = true;
          finalSize = body.new_size;
        }
      } else {
        console.warn(`[public/upload] transcode call returned ${res.status} for ${finalAbs}`);
      }
    } catch (err) {
      console.warn(`[public/upload] transcode call failed for ${finalAbs}:`, err);
    }

    // Re-stat in case transcode happened so the response shows the
    // post-shrink size.
    if (finalSize === null) {
      finalSize = await stat(finalAbs).then((s) => s.size).catch(() => file.size);
    }
  }

  return NextResponse.json({
    url,
    size: finalSize ?? file.size,
    originalSize: file.size,
    transcoded,
  });
}
