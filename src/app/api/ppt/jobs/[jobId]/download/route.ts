import { NextResponse } from "next/server";

import { auth } from "@/lib/auth";
import {
  authorizePptChapterAction,
  isValidPptJobId,
} from "@/lib/ppt/jobs/authorization";
import { fetchPptJobDownload, getPptJob } from "@/lib/ppt/jobs/client";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_ERROR_BODY_BYTES = 4 * 1024;
const FORWARDED_STATUSES = new Set([200, 206, 409, 410, 416]);
const SUCCESS_STATUSES = new Set([200, 206]);
const RESPONSE_HEADER_ALLOWLIST = [
  "content-type",
  "content-disposition",
  "content-length",
  "content-range",
  "accept-ranges",
  "etag",
  "cache-control",
] as const;

function jsonError(error: string, status: number): NextResponse {
  return NextResponse.json(
    { error },
    { status, headers: { "Cache-Control": "no-store" } },
  );
}

function copyAllowedHeaders(source: Headers): Headers {
  const result = new Headers();
  for (const name of RESPONSE_HEADER_ALLOWLIST) {
    const value = source.get(name);
    if (value !== null) result.set(name, value);
  }
  return result;
}

async function cancelBody(response: Response): Promise<void> {
  await response.body?.cancel().catch(() => undefined);
}

async function readBoundedErrorBody(
  response: Response,
): Promise<ArrayBuffer | null> {
  const declaredLength = response.headers.get("content-length");
  if (
    declaredLength !== null &&
    /^\d+$/.test(declaredLength) &&
    Number(declaredLength) > MAX_ERROR_BODY_BYTES
  ) {
    await cancelBody(response);
    return null;
  }
  if (!response.body) return new ArrayBuffer(0);

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (total + value.byteLength > MAX_ERROR_BODY_BYTES) {
        await reader.cancel().catch(() => undefined);
        return null;
      }
      chunks.push(value);
      total += value.byteLength;
    }
  } finally {
    reader.releaseLock();
  }

  const body = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    body.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return body.buffer;
}

function sanitizedDownloadError(status: number): NextResponse {
  return jsonError("PPT download unavailable", status);
}

export async function GET(
  request: Request,
  context: { params: Promise<{ jobId: string }> },
) {
  const session = await auth();
  if (!session?.user) return jsonError("Unauthorized", 401);

  const { jobId } = await context.params;
  if (!isValidPptJobId(jobId)) return jsonError("Invalid job ID", 400);

  const chapterId = new URL(request.url).searchParams.get("chapterId")?.trim() || null;
  const authorization = await authorizePptChapterAction(
    session,
    chapterId,
    "ppt.read",
  );
  if (!authorization.ok) {
    return jsonError(authorization.error, authorization.status);
  }

  let job;
  try {
    job = await getPptJob(jobId);
  } catch (error) {
    const status =
      error &&
      typeof error === "object" &&
      "status" in error &&
      (error as { status?: unknown }).status === 404
        ? 404
        : 502;
    return jsonError(
      status === 404 ? "PPT job not found" : "PPT job unavailable",
      status,
    );
  }

  if (job.chapterId !== authorization.chapterId) {
    return jsonError("PPT job not found", 404);
  }

  const requestHeaders: Record<string, string> = {};
  const range = request.headers.get("range");
  const ifRange = request.headers.get("if-range");
  if (range !== null) requestHeaders.range = range;
  if (ifRange !== null) requestHeaders["if-range"] = ifRange;

  let upstream: Response;
  try {
    upstream = await fetchPptJobDownload(jobId, requestHeaders);
  } catch {
    return sanitizedDownloadError(502);
  }

  if (!FORWARDED_STATUSES.has(upstream.status)) {
    await cancelBody(upstream);
    return sanitizedDownloadError(502);
  }

  const headers = copyAllowedHeaders(upstream.headers);
  if (SUCCESS_STATUSES.has(upstream.status)) {
    return new Response(upstream.body, { status: upstream.status, headers });
  }

  let body: ArrayBuffer | null;
  try {
    body = await readBoundedErrorBody(upstream);
  } catch {
    return sanitizedDownloadError(502);
  }
  if (body === null) return sanitizedDownloadError(upstream.status);
  return new Response(body, { status: upstream.status, headers });
}
