import { getPlatformCentralStats, StatsConfigError, isStatsSlideKey, statsCardsWarning } from '@/lib/central-stats';
import { applyGeneratedSlideDefinitionConfig } from '@/lib/ppt/build-chapter-generated-slides';
/**
 * POST /api/ppt/generate-bundle
 *
 * Authenticates the manual PPT Builder request, enriches its render snapshot,
 * and submits it to the durable ZIP-only PPT job queue.
 */

import { NextRequest, NextResponse } from "next/server";
import { getDeployedBuildVersion } from "@/lib/deployed-build-version";
import {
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
import { authorizePptChapterAction } from "@/lib/ppt/jobs/authorization";
import { PptJobHttpError, PptJobTimeoutError, submitPptJob } from "@/lib/ppt/jobs/client";
import { createPptJobFingerprint } from "@/lib/ppt/jobs/fingerprint";
import { addPublicPptJobUrls, type PptJobWarning } from "@/lib/ppt/jobs/types";
import { collectSkipSafeAttachments, stablePublicSlideKey } from "@/lib/ppt/jobs/attachments";
import { reportCutoffFromPayload, slideWarning } from "@/lib/ppt/jobs/warnings";
import { buildZipDownloadFilename } from "../auto-generate/cutoff";
import {
  expandLinkedLayoutKeys,
  resolveChapterSlideLayouts,
  injectChapterLayouts,
  runtimeEffectiveTemplateKey,
} from "@/lib/ppt/chapter-layout-injection";
import { buildLayoutAssetDimensions } from "@/lib/ppt/layout-asset-lookup";
import {
  collectPrivateLayoutAssetIds,
  ensurePrivateLayoutAssetCopy,
  resolvePrivateLayoutAssetUrlsDeep,
} from "@/lib/ppt/private-layout-assets";
import type { MasterLayoutDocument } from "@/lib/ppt/master-layout";
import {
  attachChapterThemeToPayload,
  buildChapterThemePayload,
  resolveEffectiveChapterTheme,
  type EffectiveChapterTheme,
} from "@/lib/ppt/chapter-theme-payload";

export const runtime = "nodejs";

type SlideDefinition = {
  slideKey: string;
  isEnabled: boolean;
  isArchived: boolean;
  templateKey: string | null;
  config: unknown;
  statsConfigVersion?: number | null;
  label?: string | null;
  masterLayoutId?: string | null;
  appliedLayoutSnapshot?: unknown;
};

function errorResponse(
  error: string,
  status: number,
  headers?: Record<string, string>,
): NextResponse {
  return NextResponse.json({ error }, { status, headers });
}

function jobSubmissionErrorResponse(error: unknown): NextResponse {
  if (error instanceof PptJobTimeoutError) {
    // The job may still have been accepted; an identical retry attaches to it by fingerprint.
    return errorResponse("PPT service timed out", 504);
  }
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
    const authorization = await authorizePptChapterAction(
      session,
      requestedChapterId,
      "ppt.generate",
    );
    if (!authorization.ok) {
      return errorResponse(authorization.error, authorization.status);
    }
    const chapterId = authorization.chapterId;

    // chapterId selects the authorized data boundary; it is not renderer data.
    const payload: Record<string, unknown> = { ...incoming };
    delete payload.chapterId;
    const reportCutoff = reportCutoffFromPayload(payload);
    if (payload.report_cutoff != null && !reportCutoff) delete payload.report_cutoff;
    const generationWarnings: PptJobWarning[] = Array.isArray(payload.warnings)
      ? [...payload.warnings] : [];

    // Preserve the manual builder's catalog-authoritative enabled dictionary,
    // missing-asset visibility, and Diamond visibility behavior.
    let slideDefinitions: SlideDefinition[] = [];
    try {
      slideDefinitions = await prisma.slideDefinition.findMany({
        where: { chapterId },
        select: {
          slideKey: true,
          isEnabled: true,
          isArchived: true,
          templateKey: true,
          config: true,
          statsConfigVersion: true,
          label: true,
          masterLayoutId: true,
          appliedLayoutSnapshot: true,
        },
      });

      const bodySlides =
        (payload.slides as Record<string, unknown> | undefined) ?? {};
      const effectiveDefinitions = slideDefinitions.map((definition) => {
        // Archive retains isEnabled for Undo, but must never reach the deck.
        if (definition.isArchived) {
          return { slideKey: definition.slideKey, isEnabled: false };
        }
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
        if (definition.isEnabled && skipFromDeck && !isInterleaveOnlySlide(definition.slideKey, definition.templateKey)) {
          generationWarnings.push(slideWarning("SLIDE_SKIPPED_MISSING_MEDIA", definition.slideKey,
            definition.label, "Its required media is missing.", reportCutoff));
        }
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

    // Resolve manual/draft stats through the same pure contract as preview/export.
    const inputSlides = (payload.slides ?? {}) as Record<string, Record<string, unknown>>;
    const statsEnabled = (payload.enabled ?? {}) as Record<string, boolean>;
    // The base route rendered the submitted snapshot, without saved config or
    // override flags. Resolve roots from that same snapshot: merging definitions
    // can inject saved _cards before C+ detection or create unsubmitted slides.
    const statsDefinitions = Object.keys(inputSlides)
      .filter(key => isStatsSlideKey(key) && statsEnabled[key] !== false)
      .map(slideKey => {
        const stored = slideDefinitions.find(def => def.slideKey === slideKey);
        return { slideKey, config: inputSlides[slideKey], statsConfigVersion: stored?.statsConfigVersion };
      });
    if (statsDefinitions.length) {
      try {
        applyGeneratedSlideDefinitionConfig(inputSlides, statsDefinitions, { centralStats: await getPlatformCentralStats() });
        payload.slides = inputSlides;
      } catch (error) {
        if (error instanceof StatsConfigError) return NextResponse.json({ code: error.code, error: error.code }, { status: error.status });
        return NextResponse.json({ code: 'STATS_SOURCE_UNAVAILABLE', error: 'Stats could not be loaded' }, { status: 503 });
      }
    }

    const cardsWarning = statsCardsWarning(Object.entries(inputSlides).map(([slideKey, config]) => ({slideKey, config})));
    if (cardsWarning) { generationWarnings.push(cardsWarning); console.warn(cardsWarning); }

    // A manually-entered private route is not a renderer input. Resolve its
    // identity against the authorized chapter, materialize/hash-verify its
    // managed bytes, then substitute the renderer-private filesystem path.
    let payloadWithPrivateAssets: Record<string, unknown> = payload;
    try {
      const privateAssetIds = collectPrivateLayoutAssetIds(payload, chapterId);
      if (privateAssetIds.length > 0) {
        const privateAssets = await prisma.layoutAsset.findMany({
          where: { chapterId, id: { in: privateAssetIds } },
          select: { id: true, chapterId: true, filename: true, sha256: true },
        });
        if (privateAssets.length !== privateAssetIds.length) {
          return errorResponse("Invalid chapter layout asset", 400);
        }
        await Promise.all(privateAssets.map((asset) => ensurePrivateLayoutAssetCopy(asset)));
        payloadWithPrivateAssets = resolvePrivateLayoutAssetUrlsDeep(
          payload,
          chapterId,
          privateAssets,
        ) as Record<string, unknown>;
      }
    } catch {
      return errorResponse("Invalid chapter layout asset", 400);
    }

    const definitionLabels = Object.fromEntries(slideDefinitions.map(def => [def.slideKey, def.label ?? def.slideKey]));
    const externalMap = prepareExternalPptxPayload(payloadWithPrivateAssets, {
      templateKeys: Object.fromEntries(slideDefinitions.map(def => [def.slideKey, def.templateKey])),
      onMissingPresentation: ({ slideKey, attachmentKey, reason }) => {
        const publicKey = stablePublicSlideKey(slideKey);
        generationWarnings.push(slideWarning("ATTACHMENT_MISSING", publicKey,
          `${definitionLabels[publicKey] || publicKey}${attachmentKey !== slideKey ? " (Power Slot)" : ""}`, reason, reportCutoff));
      },
    });
    const resolvedPayload = resolveAssetPathsDeep(payloadWithPrivateAssets) as Record<string, unknown>;

    const enabled = resolvedPayload.enabled;
    if (enabled && typeof enabled === "object" && !Array.isArray(enabled)) {
      applyInterleaveSuppression(
        { enabled: enabled as Record<string, boolean> },
        slideDefinitions,
      );
    }

    let attachments;
    try {
      const collected = await collectSkipSafeAttachments(externalMap, resolvedPayload,
        Object.fromEntries(slideDefinitions.map((def) => [def.slideKey, def.label ?? def.slideKey])));
      attachments = collected.attachments;
      generationWarnings.push(...collected.warnings);
    } catch {
      return errorResponse("Invalid external PPT attachment", 400);
    }

    let chapterName: string | null = null;
    let payloadToSubmit: Record<string, unknown> = resolvedPayload;
    let themeAssetRows: Array<{ id: string; chapterId: string; filename: string }> = [];
    // The chapter's active theme (named presets are previewed through auto-generate / preview-slide).
    let effectiveTheme: EffectiveChapterTheme = { source: "none", presetId: null, name: "No theme", theme: null };
    try {
      effectiveTheme = await resolveEffectiveChapterTheme(prisma, chapterId);
    } catch (error) {
      console.warn("[generate-bundle] chapter theme lookup failed:", error);
    }
    try {
      const chapter = await prisma.chapter.findUnique({
        where: { id: chapterId },
        select: {
          name: true,
          pptLayoutOption: true,
          activeLayoutSnapshot: true,
          activeMasterLayoutId: true,
          isReferenceChapter: true,
        },
      });
      chapterName = chapter?.name ?? null;

      const chapterMasterLayouts = prisma.masterLayout?.findMany
        ? await prisma.masterLayout.findMany({
            where: { chapterId, isArchived: false },
            select: { id: true, name: true, document: true },
          })
        : [];
      const layoutAssets = prisma.layoutAsset?.findMany
        ? await prisma.layoutAsset.findMany({
            where: { chapterId },
            select: { id: true, chapterId: true, filename: true, width: true, height: true },
          })
        : [];
      themeAssetRows = layoutAssets;
      const chapterTheme = effectiveTheme.theme;
      const layoutResolution = resolveChapterSlideLayouts(
        {
          chapterId,
          isReferenceChapter: Boolean(chapter?.isReferenceChapter),
          pptLayoutOption: chapter?.pptLayoutOption,
          activeLayoutSnapshot: chapter?.activeLayoutSnapshot as MasterLayoutDocument | null,
          activeMasterLayoutId: chapter?.activeMasterLayoutId,
          slideDefs: slideDefinitions.map((d) => ({
            slideKey: d.slideKey,
            templateKey: d.templateKey,
            effectiveTemplateKey: runtimeEffectiveTemplateKey(
              (resolvedPayload.slides as Record<string, unknown> | undefined)?.[d.slideKey],
            ),
            label: d.label ?? d.slideKey,
            masterLayoutId: d.masterLayoutId ?? null,
            appliedLayoutSnapshot: d.appliedLayoutSnapshot as MasterLayoutDocument | null,
          })),
          masterLayouts: chapterMasterLayouts.map((l) => ({
            id: l.id,
            name: l.name,
            document: l.document as MasterLayoutDocument,
          })),
        },
        layoutAssets,
        {
          chapterTheme,
          assetDimensions: buildLayoutAssetDimensions(layoutAssets),
        },
      );
      payloadToSubmit = injectChapterLayouts({
        body: resolvedPayload,
        chapterId,
        isReferenceChapter: Boolean(chapter?.isReferenceChapter),
        resolution: {
          ...layoutResolution,
          linkedLayoutKeys: expandLinkedLayoutKeys(
            layoutResolution.linkedLayoutKeys,
            Object.keys(
              (resolvedPayload.slides &&
              typeof resolvedPayload.slides === "object" &&
              !Array.isArray(resolvedPayload.slides))
                ? resolvedPayload.slides as Record<string, unknown>
                : {},
            ),
          ),
        },
      });
    } catch {
      // Non-fatal if chapter lookup fails or is unmocked
    }
    // Always sent (also when no slide resolved a layout); LEGACY adds nothing else to the payload.
    payloadToSubmit = attachChapterThemeToPayload(
      payloadToSubmit,
      buildChapterThemePayload(effectiveTheme),
      themeAssetRows,
    );
    payloadToSubmit = { ...payloadToSubmit, warnings: generationWarnings,
      slide_labels: Object.fromEntries(slideDefinitions.map((def) => [def.slideKey, def.label ?? def.slideKey])) };

    const fingerprint = createPptJobFingerprint({
      chapterId,
      payload: payloadToSubmit,
      attachments,
      rendererVersion: getDeployedBuildVersion(),
    });

    try {
      const job = await submitPptJob({
        fingerprint,
        chapterId,
        downloadFilename: buildZipDownloadFilename(chapterName),
        payload: payloadToSubmit,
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
