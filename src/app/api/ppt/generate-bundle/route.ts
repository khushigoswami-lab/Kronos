/**
 * POST /api/ppt/generate-bundle
 *
 * Authenticates the manual PPT Builder request, enriches its render snapshot,
 * and submits it to the durable ZIP-only PPT job queue.
 */

import { NextRequest, NextResponse } from "next/server";
import {
  collectExternalAttachments,
  prepareExternalPptxPayload,
  resolveAssetPathsDeep,
} from "@/lib/ppt/bundle";
import { prisma } from "@/lib/prisma";
import { buildEnabledDict } from "@/lib/ppt/build-enabled-dict";
import { applyDiamondClubPayloadVisibility } from "@/lib/ppt/diamond-club-visibility";
import {
  slideHasMissingRequiredAsset,
  isInterleaveOnlySlide,
} from "@/lib/ppt/slide-asset-check";
import { resolveAuthorizedPptChapter } from "@/lib/ppt/jobs/authorization";
import { PptJobHttpError, submitPptJob } from "@/lib/ppt/jobs/client";
import { createPptJobFingerprint } from "@/lib/ppt/jobs/fingerprint";
import { addPublicPptJobUrls } from "@/lib/ppt/jobs/types";

export const runtime = "nodejs";

type SlideDefinition = {
  slideKey: string;
  isEnabled: boolean;
  templateKey: string | null;
  config: unknown;
};

function errorResponse(
  error: string,
  status: number,
  headers?: Record<string, string>,
): NextResponse {
  return NextResponse.json({ error }, { status, headers });
}

function jobSubmissionErrorResponse(error: unknown): NextResponse {
  if (error instanceof PptJobHttpError) {
    if (error.status === 400) {
      return errorResponse("PPT job request was rejected", 400);
    }
    if (error.status === 429) {
      const headers = error.retryAfter === null
        ? undefined
        : { "Retry-After": String(error.retryAfter) };
      return errorResponse("PPT generation queue is full", 429, headers);
    }
    if (error.status === 507) {
      return errorResponse("PPT job storage is unavailable", 507);
    }
  }
  return errorResponse("PPT service unavailable", 502);
}

function zipDownloadFilename(now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  }).formatToParts(now);
  const get = (type: string) =>
    parts.find((part) => part.type === type)?.value ?? "00";
  const hour = get("hour") === "24" ? "00" : get("hour");
  return `BNI_Kronos_Meeting_${get("year")}-${get("month")}-${get("day")}_${hour}-${get("minute")}-${get("second")}.zip`;
}

function applyInterleaveSuppression(
  payload: { enabled: Record<string, boolean> },
  definitions: Array<Pick<SlideDefinition, "slideKey" | "templateKey">>,
): void {
  for (const definition of definitions) {
    if (isInterleaveOnlySlide(definition.slideKey, definition.templateKey)) {
      payload.enabled[definition.slideKey] = false;
    }
  }
}

export async function POST(request: NextRequest) {
  try {
    const { auth } = await import("@/lib/auth");
    const session = await auth();
    if (!session?.user) return errorResponse("Unauthorized", 401);

    let parsedBody: unknown;
    try {
      parsedBody = await request.json();
    } catch {
      return errorResponse("Invalid JSON body", 400);
    }
    if (
      parsedBody === null ||
      typeof parsedBody !== "object" ||
      Array.isArray(parsedBody)
    ) {
      return errorResponse("Invalid JSON body", 400);
    }

    const incoming = parsedBody as Record<string, unknown>;
    const requestedChapterId =
      typeof incoming.chapterId === "string" && incoming.chapterId.trim()
        ? incoming.chapterId.trim()
        : null;
    const authorization = await resolveAuthorizedPptChapter(
      session,
      requestedChapterId,
    );
    if (!authorization.ok) {
      return errorResponse(authorization.error, authorization.status);
    }
    const chapterId = authorization.chapterId;

    // chapterId selects the authorized data boundary; it is not renderer data.
    const payload: Record<string, unknown> = { ...incoming };
    delete payload.chapterId;

    // Preserve the manual builder's catalog-authoritative enabled dictionary,
    // missing-asset visibility, and Diamond visibility behavior.
    let slideDefinitions: SlideDefinition[] = [];
    try {
      slideDefinitions = await prisma.slideDefinition.findMany({
        where: { chapterId },
        select: {
          slideKey: true,
          isEnabled: true,
          templateKey: true,
          config: true,
        },
      });

      const bodySlides =
        (payload.slides as Record<string, unknown> | undefined) ?? {};
      const effectiveDefinitions = slideDefinitions.map((definition) => {
        const liveSlide = bodySlides[definition.slideKey];
        const config =
          liveSlide &&
          typeof liveSlide === "object" &&
          !Array.isArray(liveSlide) &&
          Object.keys(liveSlide as Record<string, unknown>).length > 0
            ? liveSlide
            : definition.config;
        const skipFromDeck = slideHasMissingRequiredAsset(
          definition.slideKey,
          definition.templateKey,
          config,
        );
        return {
          slideKey: definition.slideKey,
          isEnabled: applyDiamondClubPayloadVisibility(
            definition.slideKey,
            definition.isEnabled && !skipFromDeck,
            liveSlide,
          ),
        };
      });
      payload.enabled = buildEnabledDict(
        effectiveDefinitions,
        payload.enabled,
      );
    } catch (error) {
      console.warn("[generate-bundle] enabled-dict enrichment skipped:", error);
    }

    const externalMap = prepareExternalPptxPayload(payload);
    const resolvedPayload = resolveAssetPathsDeep(payload) as Record<string, unknown>;

    const enabled = resolvedPayload.enabled;
    if (enabled && typeof enabled === "object" && !Array.isArray(enabled)) {
      applyInterleaveSuppression(
        { enabled: enabled as Record<string, boolean> },
        slideDefinitions,
      );
    }

    let attachments;
    try {
      attachments = await collectExternalAttachments(externalMap);
    } catch {
      return errorResponse("Invalid external PPT attachment", 400);
    }

    const fingerprint = createPptJobFingerprint({
      chapterId,
      payload: resolvedPayload,
      attachments,
    });

    try {
      const job = await submitPptJob({
        fingerprint,
        chapterId,
        downloadFilename: zipDownloadFilename(),
        payload: resolvedPayload,
        attachments,
        contractVersion: 1,
      });
      return NextResponse.json(addPublicPptJobUrls(job), { status: 202 });
    } catch (error) {
      return jobSubmissionErrorResponse(error);
    }
  } catch {
    return errorResponse("Failed to prepare PPT generation", 500);
  }
}
