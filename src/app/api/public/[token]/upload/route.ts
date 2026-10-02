import path from "path";
import { createHash } from "crypto";
import { readFile, realpath, stat } from "node:fs/promises";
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

type TranscodeReceipt = {
  jobId: string;
  status: "QUEUED" | "READY" | "SKIPPED" | "FAILED" | "STALE";
  source_path: string;
  source_size: number;
  source_sha256: string;
  derived_path: string;
  derived_size: number | null;
  derived_sha256: string | null;
};

function sha256(bytes: Uint8Array): string {
  return createHash("sha256").update(bytes).digest("hex");
}

function uploadUrlForPath(uploadRoot: string, absolutePath: string): string | null {
  const relative = path.relative(uploadRoot, absolutePath);
  if (!relative || relative.startsWith("..") || path.isAbsolute(relative)) return null;
  return `/uploads/${relative.split(path.sep).join("/")}`;
}

async function receiptOwnsCurrentVersion(input: {
  receipt: TranscodeReceipt;
  jobId: string;
  sourcePath: string;
  uploadRoot: string;
  sourceSize: number;
  sourceSha256: string;
}): Promise<{ sourcePath: string; uploadRoot: string; derivedPath: string } | null> {
  const { receipt } = input;
  if (
    receipt.jobId !== input.jobId ||
    receipt.source_size !== input.sourceSize ||
    receipt.source_sha256 !== input.sourceSha256 ||
    receipt.derived_size === null ||
    !receipt.derived_sha256
  ) return null;
  try {
    const [sourcePath, receiptSourcePath, uploadRoot, derivedPath] = await Promise.all([
      realpath(input.sourcePath), realpath(receipt.source_path), realpath(input.uploadRoot), realpath(receipt.derived_path),
    ]);
    const sourceName = path.parse(sourcePath).name;
    if (
      receiptSourcePath !== sourcePath ||
      sourcePath === derivedPath ||
      path.dirname(sourcePath) !== path.dirname(derivedPath) ||
      !path.basename(derivedPath).startsWith(`${sourceName}.derived-`) ||
      path.relative(uploadRoot, derivedPath).startsWith("..") ||
      path.isAbsolute(path.relative(uploadRoot, derivedPath))
    ) return null;
    return { sourcePath, uploadRoot, derivedPath };
  } catch {
    return null;
  }
}

async function receiptFetch(url: string, init?: RequestInit): Promise<Response> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 2_000);
  try {
    return await fetch(url, { ...init, cache: "no-store", signal: controller.signal });
  } finally {
    clearTimeout(timeout);
  }
}

async function waitForVerifiedDerivative(input: {
  sourcePath: string;
  uploadRoot: string;
  sourceBytes: Uint8Array;
}): Promise<
  | { status: "READY"; url: string; size: number; receipt: TranscodeReceipt }
  | { status: "PENDING_SOURCE_FALLBACK" | "FAILED_SOURCE_FALLBACK" | "UNAVAILABLE_SOURCE_FALLBACK"; receipt?: TranscodeReceipt }
> {
  const expectedSourceSha = sha256(input.sourceBytes);
  try {
    const started = await receiptFetch(`${PPT_SERVICE_URL}/transcode-video`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ path: input.sourcePath }),
    });
    if (started.status !== 202) return { status: "UNAVAILABLE_SOURCE_FALLBACK" };
    const queued = await started.json() as TranscodeReceipt;
    if (!queued.jobId || queued.source_path !== input.sourcePath || queued.source_size !== input.sourceBytes.byteLength || queued.source_sha256 !== expectedSourceSha) {
      return { status: "FAILED_SOURCE_FALLBACK" };
    }

    for (const delayMs of [0, 150, 400]) {
      if (delayMs) await new Promise((resolve) => setTimeout(resolve, delayMs));
      const statusResponse = await receiptFetch(`${PPT_SERVICE_URL}/transcode-video/${queued.jobId}?path=${encodeURIComponent(input.sourcePath)}`);
      if (!statusResponse.ok) return { status: "FAILED_SOURCE_FALLBACK", receipt: queued };
      const receipt = await statusResponse.json() as TranscodeReceipt;
      if (receipt.status === "QUEUED") continue;
      if (receipt.status !== "READY") return { status: "FAILED_SOURCE_FALLBACK", receipt };
      const owned = await receiptOwnsCurrentVersion({
        receipt, jobId: queued.jobId, sourcePath: input.sourcePath, uploadRoot: input.uploadRoot,
        sourceSize: input.sourceBytes.byteLength, sourceSha256: expectedSourceSha,
      });
      if (!owned) return { status: "FAILED_SOURCE_FALLBACK", receipt };
      const derivedUrl = uploadUrlForPath(owned.uploadRoot, owned.derivedPath);
      if (!derivedUrl) return { status: "FAILED_SOURCE_FALLBACK", receipt };
      const [currentSource, derivedStats, derivedBytes] = await Promise.all([
        readFile(owned.sourcePath), stat(owned.derivedPath), readFile(owned.derivedPath),
      ]);
      if (sha256(currentSource) !== expectedSourceSha || sha256(derivedBytes) !== receipt.derived_sha256 || derivedStats.size !== receipt.derived_size) {
        return { status: "FAILED_SOURCE_FALLBACK", receipt };
      }
      return { status: "READY", url: derivedUrl, size: derivedStats.size, receipt };
    }
    return { status: "PENDING_SOURCE_FALLBACK", receipt: queued };
  } catch (error) {
    console.warn(`[public/upload] verified transcode failed for ${input.sourcePath}:`, error);
    return { status: "UNAVAILABLE_SOURCE_FALLBACK" };
  }
}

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
  let transcodeStatus = "NOT_REQUESTED";
  let finalUrl = url;
  let finalSize = file.size;
  let transcodeReceipt: TranscodeReceipt | undefined;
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
    const sourceBytes = await readFile(finalAbs);
    const result = await waitForVerifiedDerivative({
      sourcePath: finalAbs,
      uploadRoot: path.resolve(UPLOAD_DIR),
      sourceBytes,
    });
    transcodeStatus = result.status;
    transcodeReceipt = result.receipt;
    if (result.status === "READY") {
      finalUrl = result.url;
      finalSize = result.size;
      transcoded = true;
    }

  }

  return NextResponse.json({
    url: finalUrl,
    sourceUrl: url,
    size: finalSize,
    originalSize: file.size,
    transcoded,
    transcodeStatus,
    transcodeReceipt,
  });
}
