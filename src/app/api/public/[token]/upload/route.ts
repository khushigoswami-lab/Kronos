import path from "path";
import { createHash } from "crypto";
import { readFile, realpath } from "node:fs/promises";
import { NextRequest, NextResponse } from "next/server";
import { resolveChapterByToken } from "@/lib/public-token";
import { prisma } from "@/lib/prisma";
import { Prisma } from "@prisma/client";
import { saveFile, validateFile, FileCategory } from "@/lib/upload";
import { fetchVideoTranscode, type VideoTranscodeReceipt } from "@/lib/uploads/video-transcode";
import { requireProfileAccess } from "@/lib/profile-access";
import { resolveTrustedProfileOtpRecipient } from "@/lib/profile-otp-policy";
import { SvgUploadError } from "@/lib/validations/profile-uploads";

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

function sha256(bytes: Uint8Array): string {
  return createHash("sha256").update(bytes).digest("hex");
}

async function startSourceBoundTranscode(input: {
  sourcePath: string;
  sourceBytes: Uint8Array;
}): Promise<
  | { status: VideoTranscodeReceipt["status"]; receipt: VideoTranscodeReceipt }
  | { status: "UNAVAILABLE_SOURCE_FALLBACK" | "FAILED_SOURCE_FALLBACK"; receipt?: undefined }
> {
  const expectedSourceSha = sha256(input.sourceBytes);
  try {
    const started = await fetchVideoTranscode(`${PPT_SERVICE_URL}/transcode-video`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ path: input.sourcePath }),
    });
    if (started.status !== 202) return { status: "UNAVAILABLE_SOURCE_FALLBACK" };
    const queued = await started.json() as VideoTranscodeReceipt;
    if (!queued.jobId || queued.source_path !== input.sourcePath || queued.source_size !== input.sourceBytes.byteLength || queued.source_sha256 !== expectedSourceSha) {
      return { status: "FAILED_SOURCE_FALLBACK" };
    }
    return { status: queued.status, receipt: queued };
  } catch (error) {
    console.warn(`[public/upload] verified transcode failed for ${input.sourcePath}:`, error);
    return { status: "UNAVAILABLE_SOURCE_FALLBACK" };
  }
}

import { requirePublicPin } from "@/lib/public-pin";

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ token: string }> }
) {
  const { token } = await params;
  const chapter = await resolveChapterByToken(token);
  if (!chapter) {
    return NextResponse.json({ error: "Invalid token" }, { status: 404 });
  }

  const pinCheck = await requirePublicPin(request, chapter);
  if (pinCheck) return pinCheck;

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
  const access = await requireProfileAccess(request, {
    chapterSettings: chapter.settings,
    chapterId: chapter.id,
    memberId,
    recipient: resolveTrustedProfileOtpRecipient(member.email),
  });
  if (!access.ok) return access.response;

  // Validate file
  const validationError = validateFile(file, category);
  if (validationError) {
    return NextResponse.json({ error: validationError }, { status: 400 });
  }

  let url: string;
  try {
    url = await saveFile(
      file, chapter.id, memberId, category,
      index ? parseInt(index, 10) : undefined
    );
  } catch (error) {
    if (error instanceof SvgUploadError) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    throw error;
  }

  // Public-profile videos go through the same shrink pipeline as the
  // slide-content uploads. ppt-service has the uploads_data volume mounted
  // at /app/uploads (the PROFILE_UPLOADS_ROOT path-safety branch added in
  // the same MR), so the absolute path passed here resolves correctly on
  // the python side. Failures don't block the upload — original is still
  // served; we just won't have transcoded.
  const transcoded = false;
  let transcodeStatus = "NOT_REQUESTED";
  let transcodeReceipt: VideoTranscodeReceipt | undefined;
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
    // ppt-service canonicalizes paths before recording a receipt. Canonicalize
    // here too so Windows short-name aliases cannot make a valid receipt look
    // like it belongs to a different source version.
    const sourcePath = await realpath(finalAbs);
    const sourceBytes = await readFile(sourcePath);
    const result = await startSourceBoundTranscode({
      sourcePath,
      sourceBytes,
    });
    transcodeStatus = result.status;
    transcodeReceipt = result.receipt;
  }

  // Link the uploaded URL into ProfileDraft immediately so canonical media authorization
  // has reference authority before client debounced autosave runs.
  try {
    const draft = await prisma.profileDraft?.findUnique?.({
      where: { memberId },
      select: { draftData: true },
    });
    const currentData = (draft?.draftData && typeof draft.draftData === "object" && !Array.isArray(draft.draftData))
      ? (draft.draftData as Record<string, unknown>)
      : {};
    const nextData = { ...currentData };
    if (category === "photo") nextData.memberPhotoUrl = url;
    else if (category === "logo") nextData.companyLogoUrl = url;
    else if (category === "video") nextData.productServiceVideo = url;
    else if (category === "product") {
      const existing = Array.isArray(nextData.productPhotos) ? [...nextData.productPhotos] : [];
      const idx = index ? parseInt(index, 10) : existing.length;
      existing[idx] = url;
      nextData.productPhotos = existing;
    }
    await prisma.profileDraft?.upsert?.({
      where: { memberId },
      update: { draftData: nextData as Prisma.InputJsonValue },
      create: { memberId, draftData: nextData as Prisma.InputJsonValue },
    });
  } catch (err) {
    console.warn(`[public/upload] failed to link draft for member ${memberId}:`, err);
  }

  return NextResponse.json({
    url,
    sourceUrl: url,
    size: file.size,
    originalSize: file.size,
    transcoded,
    transcodeStatus,
    transcodeReceipt,
  });
}
