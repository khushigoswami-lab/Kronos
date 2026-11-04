import { NextResponse } from "next/server";

import { auth } from "@/lib/auth";
import {
  authorizePptChapterAction,
  isValidPptJobId,
} from "@/lib/ppt/jobs/authorization";
import { getPptJob } from "@/lib/ppt/jobs/client";
import { cacheDeckNumberingIfNewer, captureDeckNumberingSelection } from "@/lib/ppt/jobs/numbering";
import { addPublicPptJobUrls } from "@/lib/ppt/jobs/types";
import { isSampleDeckFilename } from "@/lib/ppt/generators/sample-placeholders.mjs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const STATUS_HEADERS = { "Cache-Control": "no-store" };

function errorResponse(error: string, status: number): NextResponse {
  return NextResponse.json(
    { error },
    { status, headers: STATUS_HEADERS },
  );
}

function lookupFailureStatus(error: unknown): 404 | 410 | 502 {
  if (error && typeof error === "object" && "status" in error) {
    const status = (error as { status?: unknown }).status;
    if (status === 404 || status === 410) return status;
  }
  return 502;
}

export async function GET(
  request: Request,
  context: { params: Promise<{ jobId: string }> },
) {
  const session = await auth();
  if (!session?.user) return errorResponse("Unauthorized", 401);

  const { jobId } = await context.params;
  if (!isValidPptJobId(jobId)) {
    return errorResponse("Invalid job ID", 400);
  }

  const chapterId = new URL(request.url).searchParams.get("chapterId")?.trim() || null;
  const authorization = await authorizePptChapterAction(
    session,
    chapterId,
    "ppt.read",
  );
  if (!authorization.ok) {
    return errorResponse(authorization.error, authorization.status);
  }

  const pollToken = await captureDeckNumberingSelection(authorization.chapterId)
    .catch(() => { console.error("[ppt-job] numbering selection read failed"); return undefined; });
  let job;
  try {
    job = await getPptJob(jobId);
  } catch (error) {
    const status = lookupFailureStatus(error);
    return errorResponse(
      status === 404 ? "PPT job not found" : "PPT job unavailable",
      status,
    );
  }

  if (job.chapterId !== authorization.chapterId) {
    return errorResponse("PPT job not found", 404);
  }

  if (
    job.status === "READY" &&
    job.completedAt && pollToken !== undefined &&
    // A sample deck never publishes slide numbering (its file name starts with the sample prefix).
    !isSampleDeckFilename(job.filename)
  ) {
    await cacheDeckNumberingIfNewer({
      chapterId: job.chapterId,
      jobId: job.jobId,
      slideKeys: job.slideKeys,
      slidesCount: job.slidesCount ?? job.slideKeys.length,
      generatedAt: job.completedAt,
    }, { pollToken }).catch(() => console.error("[ppt-job] numbering cache failed"));
  }

  return NextResponse.json(addPublicPptJobUrls(job), {
    status: job.status === "EXPIRED" ? 410 : 200,
    headers: STATUS_HEADERS,
  });
}
