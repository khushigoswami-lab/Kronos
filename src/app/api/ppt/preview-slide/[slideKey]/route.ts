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

    // Provide clean fallback preview placeholders when slide data has no populated member/people
    const template = slide.templateKey || SLIDE_TEMPLATE_MAP[slideKey] || "title_only";
    if (template === "single_person" || template === "side_by_side") {
      if (!data.name && !data.company && !data.category && !data.photo) {
        data = {
          title: (data.title as string) || slide.label,
          name: "Member Name",
          category: "Category",
          company: "Company Name",
          ...data,
        };
      }
    } else if (template === "multi_person" || template === "sponsor" || template === "champion") {
      if (!data.people || (Array.isArray(data.people) && data.people.length === 0)) {
        data = {
          title: (data.title as string) || slide.label,
          people: [
            { name: "Partner 1", company: "Company 1", category: "Category 1" },
            { name: "Partner 2", company: "Company 2", category: "Category 2" },
            { name: "Partner 3", company: "Company 3", category: "Category 3" },
            { name: "Partner 4", company: "Company 4", category: "Category 4" },
          ],
          ...data,
        };
      }
    } else if (template === "presenter_card" || template === "mentor_card") {
      if (!data.name && !data.company && !data.category) {
        data = {
          title: (data.title as string) || slide.label,
          name: "Presenter Name",
          company: "Company Name",
          category: "Category",
          ...data,
        };
      }
    } else if (template === "video") {
      data = {
        title: (data.title as string) || slide.label,
        ...data,
      };
    } else if (template === "welcome") {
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
    } else if (template === "visitor_welcome") {
      if (!data.visitors || (Array.isArray(data.visitors) && data.visitors.length === 0)) {
        data = {
          title: (data.title as string) || slide.label,
          visitors: [
            { visitor_name: "Visitor Name 1", company: "Company 1", invited_by: "Host Member 1" },
            { visitor_name: "Visitor Name 2", company: "Company 2", invited_by: "Host Member 2" },
          ],
          ...data,
        };
      }
    } else if (template === "education_slot") {
      if (!data.video_path && !data.image && !data.pptx_path) {
        data = {
          title: (data.title as string) || slide.label,
          _is_preview: true,
          ...data,
        };
      }
    } else if (template === "power_slot") {
      if (!data.media_path && !data.media_type && !data.power_slots) {
        data = {
          title: (data.title as string) || slide.label,
          media_type: "video",
          next_presenter: "Next Presenter",
          _is_preview: true,
          ...data,
        };
      }
    } else if (template === "quote") {
      if (!data.content) {
        data = {
          title: (data.title as string) || slide.label,
          content: "Success isn't just about what you accomplish in your life,\nit's about what you inspire others to do.",
          ...data,
        };
      }
    } else if (template === "blank") {
      data = {
        title: (data.title as string) || slide.label,
        body_text: (data.body_text as string) || "Blank Slide Canvas",
        ...data,
      };
    } else if (template === "traffic_lights") {
      data = {
        title: (data.title as string) || slide.label,
        green: data.green ?? 15,
        yellow: data.yellow ?? 8,
        red: data.red ?? 3,
        members: data.members ?? [
          { name: "Green Member 1", color: "green" },
          { name: "Yellow Member 1", color: "yellow" },
          { name: "Red Member 1", color: "red" },
        ],
        ...data,
      };
    } else if (template === "stats") {
      data = {
        title: (data.title as string) || slide.label,
        stats: data.stats ?? [
          { label: "Referrals", value: "120" },
          { label: "Visitors", value: "25" },
        ],
        ...data,
      };
    } else if (template === "big_value") {
      data = {
        title: (data.title as string) || slide.label,
        value: data.value ?? "₹1.5 Cr",
        caption: data.caption ?? "Thank You For Closed Business",
        ...data,
      };
    } else if (template === "core_values" || template === "ethics" || template === "title_only") {
      data = {
        title: (data.title as string) || slide.label,
        ...data,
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
