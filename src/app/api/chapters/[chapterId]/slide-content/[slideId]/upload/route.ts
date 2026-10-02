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
import { writeFile, mkdir, readFile, realpath, stat } from "node:fs/promises";
import path from "path";
import { createHash, randomUUID } from "crypto";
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

function slideUrlForPath(uploadRoot: string, absolutePath: string): string | null {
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
      const derivedUrl = slideUrlForPath(owned.uploadRoot, owned.derivedPath);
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
    console.warn(`[slide-content/upload] verified transcode failed for ${input.sourcePath}:`, error);
    return { status: "UNAVAILABLE_SOURCE_FALLBACK" };
  }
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
    let finalFileUrl = fileUrl;
    let transcodeStatus = "NOT_REQUESTED";
    let transcodeReceipt: TranscodeReceipt | undefined;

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
      const transcode = await waitForVerifiedDerivative({
        sourcePath: filePath,
        uploadRoot: path.join(process.cwd(), "public", "uploads"),
        sourceBytes: bytes,
      });
      transcodeStatus = transcode.status;
      transcodeReceipt = transcode.receipt;
      if (transcode.status === "READY") {
        finalFileUrl = transcode.url;
        postProcessedSize = transcode.size;
        didTranscode = true;
      }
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
      fileUrl: finalFileUrl,
      sourceFileUrl: fileUrl,
      filename,
      size: finalSize,
      originalSize: file.size,
      transcoded: didTranscode,
      transcodeStatus,
      transcodeReceipt,
      compressed: didCompress,
    });
  } catch (error) {
    console.error("Error uploading slide-content file:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
