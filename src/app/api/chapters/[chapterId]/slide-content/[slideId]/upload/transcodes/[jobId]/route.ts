import { createHash } from "node:crypto";
import path from "node:path";
import { readFile, realpath, stat } from "node:fs/promises";
import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { userMayAccessChapterRoute } from "@/lib/chapter-api-access";
import { isSafePathSegment } from "@/lib/uploads/slide-content-upload";

const PPT_SERVICE_URL =
  process.env.PPT_SERVICE_URL ||
  (process.env.NODE_ENV === "production" ? "http://ppt-service:5051" : "http://127.0.0.1:5051");
const VIDEO_EXTENSIONS = new Set([".mp4", ".webm", ".mov"]);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type Receipt = {
  jobId: string;
  status: "QUEUED" | "RETRYABLE" | "READY" | "SKIPPED" | "FAILED" | "STALE";
  source_path: string;
  source_size: number;
  source_sha256: string;
  derived_path: string;
  derived_size: number | null;
  derived_sha256: string | null;
};

type RouteParams = Promise<{ chapterId: string; slideId: string; jobId: string }>;

function sha256(bytes: Uint8Array): string {
  return createHash("sha256").update(bytes).digest("hex");
}

function statusUrl(input: { chapterId: string; slideId: string; jobId: string; sourceUrl: string }): string {
  const query = new URLSearchParams({ sourceUrl: input.sourceUrl });
  return `/api/chapters/${encodeURIComponent(input.chapterId)}/slide-content/${encodeURIComponent(input.slideId)}/upload/transcodes/${encodeURIComponent(input.jobId)}/file?${query}`;
}

async function serviceFetch(url: string, init?: RequestInit): Promise<Response> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 2_000);
  try {
    return await fetch(url, { ...init, cache: "no-store", signal: controller.signal });
  } finally {
    clearTimeout(timeout);
  }
}

async function authorizeChapter(chapterId: string): Promise<NextResponse | null> {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (session.user.role !== "SUPER_ADMIN" && !(session.user.planKeys ?? []).includes("ppt")) {
    return NextResponse.json({ error: "This chapter does not have the ppt plan." }, { status: 403 });
  }
  if (session.user.role === "CHAPTER_ADMIN" && !(await userMayAccessChapterRoute(session.user, chapterId))) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  return null;
}

async function ownedSlideSource(input: {
  chapterId: string;
  slideId: string;
  sourceUrl: string;
}): Promise<string | null> {
  const prefix = `/uploads/slide-content/${input.chapterId}/${input.slideId}/`;
  if (!input.sourceUrl.startsWith(prefix)) return null;
  const root = path.resolve(process.cwd(), "public", "uploads");
  const relative = input.sourceUrl.slice("/uploads/".length);
  const expectedDir = path.resolve(root, "slide-content", input.chapterId, input.slideId);
  const candidate = path.resolve(root, relative);
  if (
    candidate === expectedDir ||
    !candidate.startsWith(`${expectedDir}${path.sep}`) ||
    !VIDEO_EXTENSIONS.has(path.extname(candidate).toLowerCase())
  ) return null;
  try {
    const [resolvedRoot, resolvedExpectedDir, resolvedCandidate] = await Promise.all([
      realpath(root), realpath(expectedDir), realpath(candidate),
    ]);
    if (
      !resolvedCandidate.startsWith(`${resolvedRoot}${path.sep}`) ||
      !resolvedCandidate.startsWith(`${resolvedExpectedDir}${path.sep}`)
    ) return null;
    return resolvedCandidate;
  } catch {
    return null;
  }
}

export async function resolvePrivateSlideTranscode(request: NextRequest, params: RouteParams) {
  const { chapterId, slideId, jobId } = await params;
  if (!UUID.test(jobId) || !isSafePathSegment(chapterId) || !isSafePathSegment(slideId)) {
    return { error: NextResponse.json({ error: "Invalid transcode request" }, { status: 400 }) };
  }
  const authorization = await authorizeChapter(chapterId);
  if (authorization) return { error: authorization };
  const sourceUrl = request.nextUrl.searchParams.get("sourceUrl");
  if (!sourceUrl) return { error: NextResponse.json({ error: "sourceUrl is required" }, { status: 400 }) };
  const sourcePath = await ownedSlideSource({ chapterId, slideId, sourceUrl });
  if (!sourcePath) return { error: NextResponse.json({ error: "Invalid source version" }, { status: 403 }) };
  return { chapterId, slideId, jobId, sourceUrl, sourcePath };
}

export async function GET(request: NextRequest, { params }: { params: RouteParams }) {
  const owned = await resolvePrivateSlideTranscode(request, params);
  if ("error" in owned) return owned.error;

  let response: Response;
  try {
    response = await serviceFetch(
      `${PPT_SERVICE_URL}/transcode-video/${encodeURIComponent(owned.jobId)}?path=${encodeURIComponent(owned.sourcePath)}`,
    );
    if (response.status === 404 || response.status === 409) {
      return NextResponse.json({ jobId: owned.jobId, status: "FAILED", sourceFileUrl: owned.sourceUrl });
    }
    if (!response.ok) return NextResponse.json({ error: "Transcode receipt unavailable" }, { status: 502 });
  } catch {
    return NextResponse.json({ error: "Transcode receipt unavailable" }, { status: 502 });
  }

  let receipt = await response.json() as Receipt;
  const [sourceBytes, sourceStats] = await Promise.all([readFile(owned.sourcePath), stat(owned.sourcePath)]);
  const sourceIsCurrent = (candidate: Receipt) =>
    candidate.jobId === owned.jobId &&
    candidate.source_path === owned.sourcePath &&
    candidate.source_size === sourceStats.size &&
    candidate.source_sha256 === sha256(sourceBytes);
  if (!sourceIsCurrent(receipt)) {
    return NextResponse.json({ error: "Transcode receipt source mismatch" }, { status: 409 });
  }

  if (receipt.status === "RETRYABLE") {
    try {
      const retried = await serviceFetch(`${PPT_SERVICE_URL}/transcode-video`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ path: owned.sourcePath }),
      });
      if (retried.status === 202) receipt = await retried.json() as Receipt;
    } catch {
      // The bounded client poller can retry after a transient ppt-service restart.
    }
  }
  if (!sourceIsCurrent(receipt)) {
    return NextResponse.json({ error: "Transcode retry source mismatch" }, { status: 409 });
  }

  const body: Record<string, unknown> = {
    jobId: owned.jobId,
    status: receipt.status,
    sourceFileUrl: owned.sourceUrl,
    retryable: receipt.status === "RETRYABLE",
  };
  if (receipt.status === "READY" && receipt.derived_size && receipt.derived_sha256) {
    body.previewUrl = statusUrl(owned);
  }
  return NextResponse.json(body, { headers: { "Cache-Control": "no-store" } });
}
