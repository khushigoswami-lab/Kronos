import path from "node:path";
import { createHash } from "node:crypto";
import { readFile, realpath, stat } from "node:fs/promises";
import { NextRequest, NextResponse } from "next/server";
import { resolveChapterByToken } from "@/lib/public-token";
import { prisma } from "@/lib/prisma";
import { requireProfileAccess } from "@/lib/profile-access";
import { resolveTrustedProfileOtpRecipient } from "@/lib/profile-otp-policy";
import {
  fetchVideoTranscode,
  publicVideoTranscodeFileUrl,
  type VideoTranscodeReceipt,
} from "@/lib/uploads/video-transcode";

const UPLOAD_DIR = process.env.UPLOAD_DIR || "./uploads";
const PPT_SERVICE_URL =
  process.env.PPT_SERVICE_URL ||
  (process.env.NODE_ENV === "production" ? "http://ppt-service:5051" : "http://127.0.0.1:5051");

export const runtime = "nodejs";

function sha256(bytes: Uint8Array): string {
  return createHash("sha256").update(bytes).digest("hex");
}

async function ownedSourcePath(input: {
  chapterId: string;
  memberId: string;
  sourceUrl: string;
}): Promise<string | null> {
  const prefix = `/uploads/${input.chapterId}/${input.memberId}/`;
  if (!input.sourceUrl.startsWith(prefix)) return null;
  const relative = input.sourceUrl.slice("/uploads/".length);
  const root = path.resolve(UPLOAD_DIR);
  const expectedMemberDir = path.resolve(root, input.chapterId, input.memberId);
  const candidate = path.resolve(root, relative);
  if (
    candidate === expectedMemberDir ||
    !candidate.startsWith(`${expectedMemberDir}${path.sep}`) ||
    ![".mp4", ".webm", ".mov"].includes(path.extname(candidate).toLowerCase())
  ) return null;
  try {
    const [resolvedRoot, resolvedExpectedMemberDir, resolvedCandidate] = await Promise.all([
      realpath(root),
      realpath(expectedMemberDir),
      realpath(candidate),
    ]);
    if (
      !resolvedCandidate.startsWith(`${resolvedRoot}${path.sep}`) ||
      !resolvedCandidate.startsWith(`${resolvedExpectedMemberDir}${path.sep}`)
    ) return null;
    return resolvedCandidate;
  } catch {
    return null;
  }
}

export async function resolvePublicVideoTranscode(request: NextRequest, params: Promise<{ token: string; jobId: string }>) {
  const { token, jobId } = await params;
  const memberId = request.nextUrl.searchParams.get("memberId");
  const sourceUrl = request.nextUrl.searchParams.get("sourceUrl");
  if (!memberId || !sourceUrl) {
    return { error: NextResponse.json({ error: "memberId and sourceUrl are required" }, { status: 400 }) };
  }
  const chapter = await resolveChapterByToken(token);
  if (!chapter) return { error: NextResponse.json({ error: "Invalid token" }, { status: 404 }) };
  const { requirePublicPin } = await import("@/lib/public-pin");
  const pinCheck = await requirePublicPin(request, chapter);
  if (pinCheck) return { error: pinCheck };
  const member = await prisma.member.findFirst({
    where: { id: memberId, chapterId: chapter.id, status: "ACTIVE" },
    select: { id: true, email: true },
  });
  if (!member) return { error: NextResponse.json({ error: "Member not found" }, { status: 404 }) };
  const access = await requireProfileAccess(request, {
    chapterSettings: chapter.settings,
    chapterId: chapter.id,
    memberId,
    recipient: resolveTrustedProfileOtpRecipient(member.email),
  });
  if (!access.ok) return { error: access.response };
  const sourcePath = await ownedSourcePath({ chapterId: chapter.id, memberId, sourceUrl });
  if (!sourcePath) return { error: NextResponse.json({ error: "Invalid source version" }, { status: 403 }) };
  return { token, jobId, memberId, sourceUrl, sourcePath };
}

export async function GET(request: NextRequest, { params }: { params: Promise<{ token: string; jobId: string }> }) {
  const owned = await resolvePublicVideoTranscode(request, params);
  if ("error" in owned) return owned.error;

  let response: Response;
  try {
    response = await fetchVideoTranscode(
      `${PPT_SERVICE_URL}/transcode-video/${encodeURIComponent(owned.jobId)}?path=${encodeURIComponent(owned.sourcePath)}`,
    );
    if (response.status === 404 || response.status === 409) {
      return NextResponse.json({ jobId: owned.jobId, status: "FAILED", sourceUrl: owned.sourceUrl });
    }
    if (!response.ok) return NextResponse.json({ error: "Transcode receipt unavailable" }, { status: 502 });
  } catch {
    return NextResponse.json({ error: "Transcode receipt unavailable" }, { status: 502 });
  }

  let receipt = await response.json() as VideoTranscodeReceipt;
  const [sourceBytes, sourceStats] = await Promise.all([readFile(owned.sourcePath), stat(owned.sourcePath)]);
  if (
    receipt.jobId !== owned.jobId ||
    receipt.source_path !== owned.sourcePath ||
    receipt.source_size !== sourceStats.size ||
    receipt.source_sha256 !== sha256(sourceBytes)
  ) {
    return NextResponse.json({ error: "Transcode receipt source mismatch" }, { status: 409 });
  }

  if (receipt.status === "RETRYABLE") {
    try {
      const retried = await fetchVideoTranscode(`${PPT_SERVICE_URL}/transcode-video`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ path: owned.sourcePath }),
      });
      if (retried.status === 202) receipt = await retried.json() as VideoTranscodeReceipt;
    } catch {
      // Surface RETRYABLE to the bounded client poller; it will try again.
    }
  }

  if (
    receipt.jobId !== owned.jobId ||
    receipt.source_path !== owned.sourcePath ||
    receipt.source_size !== sourceStats.size ||
    receipt.source_sha256 !== sha256(sourceBytes)
  ) {
    return NextResponse.json({ error: "Transcode retry source mismatch" }, { status: 409 });
  }

  const body: Record<string, unknown> = {
    jobId: owned.jobId,
    status: receipt.status,
    sourceUrl: owned.sourceUrl,
    retryable: receipt.status === "RETRYABLE",
  };
  if (receipt.status === "READY" && receipt.derived_size && receipt.derived_sha256) {
    body.derivedUrl = publicVideoTranscodeFileUrl(owned);
  }
  return NextResponse.json(body, { headers: { "Cache-Control": "no-store" } });
}
