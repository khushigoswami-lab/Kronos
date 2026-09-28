/**
 * GET /api/ppt/preview-slide/[slideKey]?chapterId=...
 *
 * Assembles slide data and proxies to ppt-service /preview-slide which
 * builds a 1-slide PPTX and converts it to PNG via LibreOffice headless.
 * Returns the PNG image directly.
 */

import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { resolveEffectiveLayout } from "@/lib/ppt/resolve-effective-layout";
import type { MasterLayoutDocument } from "@/lib/ppt/master-layout";
import { mergeChapterThemeIntoDocument } from "@/lib/ppt/chapter-theme-elements";
import {
  buildLayoutAssetLookup,
  buildLayoutAssetDimensions,
} from "@/lib/ppt/layout-asset-lookup";
import { collectDocumentAssetIds } from "@/lib/ppt/collect-document-asset-ids";
import { stampDocumentTemplateKey } from "@/lib/ppt/chapter-layout-injection";
import { SLIDE_TEMPLATE_MAP } from "@/lib/ppt-slides";
import { getNextMeetingDate } from "@/lib/meeting-registration/next-meeting-date";
import { formatWelcomeSlideDate } from "@/lib/ppt/welcome-date";

const PPT_SERVICE_URL =
  process.env.PPT_SERVICE_URL ||
  (process.env.NODE_ENV === "production" ? "http://ppt-service:5051" : "http://127.0.0.1:5051");

export const runtime = "nodejs";
// LibreOffice cold-start can take ~15 s; warm runs are ~5 s.
export const maxDuration = 120;

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ slideKey: string }> },
) {
  const { slideKey } = await params;

  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const searchParams = request.nextUrl.searchParams;
  const chapterIdParam = searchParams.get("chapterId");
  const pageParam = searchParams.get("page");
  const page = pageParam ? Math.max(1, parseInt(pageParam, 10)) : 1;

  let chapterId: string;
  if (chapterIdParam) {
    chapterId = chapterIdParam;
  } else {
    const chapter = await prisma.chapter.findFirst({
      where: { status: "ACTIVE" },
      select: { id: true },
    });
    if (!chapter) {
      return NextResponse.json({ error: "No active chapter" }, { status: 404 });
    }
    chapterId = chapter.id;
  }

  const [slide, chapter] = await Promise.all([
    prisma.slideDefinition.findFirst({
      where: { chapterId, slideKey },
      select: {
        slideKey: true,
        slideType: true,
        isCustom: true,
        templateKey: true,
        label: true,
        config: true,
        masterLayoutId: true,
      },
    }),
    prisma.chapter.findUnique({
      where: { id: chapterId },
      select: {
        activeLayoutSnapshot: true,
        isReferenceChapter: true,
        name: true,
        tagline: true,
        meetingDay: true,
      },
    }),
  ]);

  if (!slide) {
    return NextResponse.json({ error: "Slide not found" }, { status: 404 });
  }

  // Chapter branding: resolve this one slide's effective layout the same
  // way /generate-bundle resolves every slide in a real deck, so the
  // preview thumbnail shown in /slide-manager actually matches what the
  // chapter will get in their downloaded deck — including staying blank
  // for a chapter with nothing applied, rather than falling back to
  // Kronos's baked theme (the bug this fixes).
  let chapterActiveSnapshot: MasterLayoutDocument | null = null;
  let overrideDocument: MasterLayoutDocument | null = null;
  if (chapter) {
    chapterActiveSnapshot = (chapter.activeLayoutSnapshot ?? null) as MasterLayoutDocument | null;
  }
  if (slide.masterLayoutId) {
    const override = await prisma.masterLayout.findUnique({
      where: { id: slide.masterLayoutId },
      select: { document: true },
    });
    overrideDocument = (override?.document ?? null) as MasterLayoutDocument | null;
  } else {
    const template = slide.templateKey || SLIDE_TEMPLATE_MAP[slideKey] || "title_only";
    const match = await prisma.masterLayout.findFirst({
      where: {
        chapterId,
        isArchived: false,
        OR: [
          { name: `Default — ${template}` },
          { name: `Default — ${slideKey}` },
          { name: `Default — ${slide.label}` },
          { name: slideKey },
          { name: template },
        ],
      },
      select: { document: true },
    });
    if (match?.document) {
      overrideDocument = match.document as MasterLayoutDocument;
    }
  }
  const { document: resolvedDocumentBeforeTheme } = resolveEffectiveLayout({
    slideOverrideDocument: overrideDocument,
    chapterActiveSnapshot,
  });

  // Ensure templateKey reaches ppt-service so welcome (and similar) chrome
  // early-returns work even when the active snapshot omitted templateKey.
  const slideTemplateKey =
    slide.templateKey || SLIDE_TEMPLATE_MAP[slideKey] || "title_only";
  const stampedBeforeTheme = stampDocumentTemplateKey(
    resolvedDocumentBeforeTheme,
    slideTemplateKey,
  );

  // Chapter branding: merge the chapter's Brand-panel theme (logo/header/
  // footer/background) into the resolved document the same way
  // /generate-bundle does, so the thumbnail actually matches the real deck
  // instead of only showing per-slide MasterLayout customization. Isolated
  // in its own try/catch so a lookup failure degrades to "no branding
  // applied" rather than breaking the whole preview.
  const isReferenceChapter = Boolean(chapter?.isReferenceChapter);
  let assetLookup: Record<string, string> = {};
  let resolvedDocument = stampedBeforeTheme;
  try {
    const chapterTheme = await prisma.chapterTheme.findUnique({ where: { chapterId } });
    const themeAssetIds = chapterTheme
      ? [
          chapterTheme.bgAssetId,
          chapterTheme.headerAssetId,
          chapterTheme.footerAssetId,
          chapterTheme.logoAssetId,
          chapterTheme.logo2AssetId,
          ...(Array.isArray(chapterTheme.logos)
            ? (chapterTheme.logos as Array<{ assetId?: string }>).map((l) => l.assetId)
            : []),
        ].filter((id): id is string => Boolean(id))
      : [];
    const referencedAssetIds = [
      ...new Set([...collectDocumentAssetIds(stampedBeforeTheme), ...themeAssetIds]),
    ];
    const referencedAssets = referencedAssetIds.length
      ? await prisma.layoutAsset.findMany({
          where: { id: { in: referencedAssetIds } },
          select: { id: true, chapterId: true, filename: true, width: true, height: true },
        })
      : [];
    assetLookup = buildLayoutAssetLookup(referencedAssets);
    const assetDimensions = buildLayoutAssetDimensions(referencedAssets);
    if (chapterTheme) {
      const isKronosChapter = isReferenceChapter;
      if (!isKronosChapter) {
        const slideConfig = (slide.config as Record<string, unknown> | null) ?? {};
        const docHasTimer = stampedBeforeTheme?.elements?.some((e) => (e.type as string) === "timer" || e.id?.includes("timer")) ?? false;
        const slideShowTimer = Boolean(slideConfig.showTimer) || docHasTimer;
        resolvedDocument = mergeChapterThemeIntoDocument(
          stampedBeforeTheme,
          chapterTheme,
          assetDimensions,
          { showTimer: slideShowTimer },
        );
        resolvedDocument = stampDocumentTemplateKey(resolvedDocument, slideTemplateKey);
      }
    }
  } catch (e) {
    console.warn("[preview-slide] asset lookup & branding enrichment skipped:", e);
  }

  let data: Record<string, unknown> = {};
  let customSlideDef: { template: string; label: string; fields: unknown[] } | null = null;

  if (slide.isCustom && slide.templateKey) {
    // User-created custom slides: data lives entirely in config.
    customSlideDef = {
      template: slide.templateKey,
      label: slide.label,
      fields: [],
    };
    data = (slide.config ?? {}) as Record<string, unknown>;
  } else {
    // System / designation / data-driven / rules-based slides.
    try {
      const mdRes = await fetch(`${PPT_SERVICE_URL}/meeting-data`, {
        signal: AbortSignal.timeout(10_000),
      });
      if (mdRes.ok) {
        const meetingData = (await mdRes.json()) as { slides?: Record<string, unknown> };
        const meetingDataKey = page > 1 ? `${slideKey}__${page}` : slideKey;
        const slideEntry = meetingData?.slides?.[meetingDataKey];
        if (slideEntry && typeof slideEntry === "object") {
          data = slideEntry as Record<string, unknown>;
        }
      }
    } catch {
      // Non-fatal: render template with empty data
    }
    if (
      Object.keys(data).length === 0 &&
      slide.config &&
      typeof slide.config === "object" &&
      !Array.isArray(slide.config) &&
      Object.keys(slide.config).length > 0
    ) {
      data = slide.config as Record<string, unknown>;
    }

    // Preview must never invent members, stats, or fee copy. Prefer live
    // meeting-data / SlideDefinition.config; otherwise render title chrome only.
    const template = slide.templateKey || SLIDE_TEMPLATE_MAP[slideKey] || "title_only";
    if (template === "welcome") {
      // Always use THIS chapter's name + next meeting date — never trust shared
      // ppt-service /meeting-data (it retains last-run / seed values such as
      // "09 September 2026" and caused Kronos previews to show a stale date).
      const nextMeetingIso = chapter?.meetingDay
        ? getNextMeetingDate(chapter.meetingDay)
        : null;
      data = {
        ...data,
        title: (data.title as string) || "WELCOME TO",
        chapter_name: chapter?.name?.trim() || "BNI Chapter",
        tagline:
          typeof chapter?.tagline === "string" ? chapter.tagline : (data.tagline as string) || "",
        date: nextMeetingIso
          ? formatWelcomeSlideDate(nextMeetingIso)
          : formatWelcomeSlideDate(""),
      };
    } else if (
      template === "education_slot" ||
      template === "power_slot"
    ) {
      data = {
        title: (data.title as string) || slide.label,
        _is_preview: true,
        ...data,
      };
    } else if (!data.title) {
      data = {
        ...data,
        title: slide.label,
      };
    }
  }

  let previewRes: Response;
  try {
    previewRes = await fetch(`${PPT_SERVICE_URL}/preview-slide`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        slideKey,
        data,
        ...(customSlideDef ? { customSlideDef } : {}),
        chapter_id: chapterId,
        
        resolved_layouts: { [slideKey]: resolvedDocument },
        ...(Object.keys(assetLookup).length > 0 ? { asset_lookup: assetLookup } : {}),
      }),
      signal: AbortSignal.timeout(130_000),
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ error: `ppt-service unreachable: ${msg}` }, { status: 502 });
  }

  if (!previewRes.ok) {
    const body = await previewRes.text();
    return NextResponse.json({ error: body }, { status: previewRes.status });
  }

  const png = await previewRes.arrayBuffer();
  return new NextResponse(png, {
    headers: {
      "Content-Type": "image/png",
      "Cache-Control": "private, max-age=300",
    },
  });
}
