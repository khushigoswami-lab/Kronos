/**
 * GET /api/ppt/preview-slide/[slideKey]?chapterId=...
 *
 * Assembles slide data and proxies to ppt-service /preview-slide which
 * builds a 1-slide PPTX and converts it to PNG via LibreOffice headless.
 * Returns the PNG image directly.
 */

import { NextRequest, NextResponse } from "next/server";
import { getPlatformCentralStats, StatsConfigError, isStatsSlideKey, hasStatsCards, statsCardsWarning } from "@/lib/central-stats";
import { auth } from "@/lib/auth";
import { authorizePptChapterAction } from "@/lib/ppt/jobs/authorization";
import { authorizeChapterAction } from "@/lib/authorization/chapter-action";
import { prisma } from "@/lib/prisma";
import { resolveEffectiveLayout } from "@/lib/ppt/resolve-effective-layout";
import { masterLayoutDocumentSchema, type MasterLayoutDocument } from "@/lib/ppt/master-layout";
import { resolveChapterLayoutSource } from "@/lib/ppt/layout-options";
import { mergeChapterThemeIntoDocument, themeUsesBaseLayout } from "@/lib/ppt/chapter-theme-elements";
import {
  buildLayoutAssetLookup,
  buildLayoutAssetDimensions,
} from "@/lib/ppt/layout-asset-lookup";
import { collectDocumentAssetIds } from "@/lib/ppt/collect-document-asset-ids";
import {
  expandLinkedLayoutKeys,
  injectChapterLayouts,
  resolveChapterSlideLayouts,
  runtimeEffectiveTemplateKey,
  stampDocumentTemplateKey,
} from "@/lib/ppt/chapter-layout-injection";
import {
  attachChapterThemeToPayload,
  buildChapterThemePayload,
  chapterThemeAssetIds,
  ChapterThemePresetNotFoundError,
  resolveEffectiveChapterTheme,
  type EffectiveChapterTheme,
} from "@/lib/ppt/chapter-theme-payload";
import { SLIDE_TEMPLATE_MAP } from "@/lib/ppt-slides";
import { getNextMeetingDate } from "@/lib/meeting-registration/next-meeting-date";
import { formatWelcomeSlideDate } from "@/lib/ppt/welcome-date";
import {
  applyGeneratedSlideDefinitionConfig,
  buildChapterGeneratedSlides,
} from "@/lib/ppt/build-chapter-generated-slides";
import {
  isPresentationPreviewLane,
  selectGeneratedPreviewPage,
} from "@/lib/ppt/generated-preview-page";
import {
  buildReviewedDraftRoleMappingSlides,
} from "@/lib/ppt/draft-role-mapping-preview";
import { RoleSlideLinkError } from "@/lib/ppt/role-slide-link-preview";
import { proposedNewRoleSchema, validateNewRoleTemplatePreview } from "@/lib/ppt/new-role-template-preview";
import { buildCopyIndex } from '@/lib/ppt/copy-follows-original.mjs';
import { isEmptyDesignationSlide } from "@/lib/ppt/generators/designation-core.mjs";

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
  let { slideKey } = await params;
  let previewOf: string | null = null;

  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const searchParams = request.nextUrl.searchParams;
  const chapterId = searchParams.get("chapterId")?.trim();
  if (!chapterId) {
    return NextResponse.json({ error: "Explicit chapterId is required" }, { status: 400 });
  }
  const pageParam = searchParams.get("page");
  const page = pageParam ? Math.max(1, parseInt(pageParam, 10)) : 1;

  const authorization = await authorizePptChapterAction(
    session,
    chapterId,
    "ppt.read",
  );
  if (!authorization.ok) {
    return NextResponse.json({ error: authorization.error }, { status: authorization.status });
  }

  // Render with a named preset (in memory) instead of the active theme; unknown / foreign ids are 404.
  let effectiveTheme: EffectiveChapterTheme;
  try {
    effectiveTheme = await resolveEffectiveChapterTheme(
      prisma,
      chapterId,
      searchParams.get("themePresetId")?.trim() || null,
    );
  } catch (error) {
    if (error instanceof ChapterThemePresetNotFoundError) {
      return NextResponse.json({ error: "Theme preset not found" }, { status: 404 });
    }
    throw error;
  }

  const [requestedSlide, chapter] = await Promise.all([
    prisma.slideDefinition.findFirst({
      where: { chapterId, slideKey },
      select: {
        id: true,
        chapterId: true,
        copyOfSlideId: true,
        isArchived: true,
        slideKey: true,
        slideType: true,
        isCustom: true,
        templateKey: true,
        label: true,
        config: true,
        statsConfigVersion: true,
        masterLayoutId: true,
        appliedLayoutSnapshot: true,
      },
    }),
    prisma.chapter.findUnique({
      where: { id: chapterId },
      select: {
        activeLayoutSnapshot: true,
        activeMasterLayoutId: true,
        pptLayoutOption: true,
        isReferenceChapter: true,
        name: true,
        tagline: true,
        meetingDay: true,
      },
    }),
  ]);

  if (!requestedSlide) {
    return NextResponse.json({ error: "Slide not found" }, { status: 404 });
  }
  let slide = requestedSlide;
  if (slide.copyOfSlideId) {
    const definitions = await prisma.slideDefinition.findMany({ where: { chapterId } });
    const root = buildCopyIndex(definitions).rootFor(definitions.find(def => def.id === slide.id)!);
    if (!root) return NextResponse.json({ code: 'COPY_ORIGINAL_UNAVAILABLE', error: 'The original slide is unavailable.' }, { status: 409 });
    slide = root;
    slideKey = root.slideKey;
    previewOf = root.slideKey;
  }

  let data: Record<string, unknown> = {};
  let customSlideDef: { template: string; label: string; fields: unknown[] } | null = null;

  if (slide.isCustom && slide.templateKey) {
    // Custom definitions still tell ppt-service which otherwise-unknown
    // template to render. DESIGNATION data itself is generated below so its
    // mapped assignee is shown just as it is in the deck.
    customSlideDef = {
      template: slide.templateKey,
      label: slide.label,
      fields: [],
    };
  }

  if (slide.isCustom && slide.slideType !== "DESIGNATION" && slide.templateKey && !isStatsSlideKey(slide.slideKey)) {
    data = (slide.config ?? {}) as Record<string, unknown>;
  } else {
    // System / designation / data-driven / rules-based slides use the same
    // chapter-scoped builder as export. Never read the singleton ppt-service
    // meeting-data cache here: it can belong to another chapter or period.
    try {
      const generated = await buildChapterGeneratedSlides(chapterId, {});
      applyGeneratedSlideDefinitionConfig(generated.slides, [slide], { centralStats: isStatsSlideKey(slide.slideKey) ? await getPlatformCentralStats() : undefined });
      if (isEmptyDesignationSlide(generated.slides, slideKey)) {
        return NextResponse.json({ error: "No active role holders" }, { status: 404 });
      }
      const slideEntry = selectGeneratedPreviewPage(generated.slides, slideKey, page);
      if (isPresentationPreviewLane(slideKey) && !slideEntry) {
        return NextResponse.json({ error: "Preview page not found" }, { status: 404 });
      }
      if (slideEntry && typeof slideEntry === "object") data = slideEntry;
    } catch (error) {
      if (error instanceof StatsConfigError) return NextResponse.json({ code: error.code, error: error.code }, { status: error.status });
      if (isStatsSlideKey(slide.slideKey) && !hasStatsCards(slide.slideKey, slide.config)) return NextResponse.json({ code: 'STATS_SOURCE_UNAVAILABLE', error: 'Stats could not be loaded' }, { status: 503 });
      // A data-source failure keeps the existing factual config fallback;
      // no singleton or synthetic member data is introduced.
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
    const template = runtimeEffectiveTemplateKey(data) || slide.templateKey || SLIDE_TEMPLATE_MAP[slideKey] || "title_only";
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
    } else if (!data.title && !isStatsSlideKey(slide.slideKey)) {
      data = {
        ...data,
        title: slide.label,
      };
    }
  }

  // Use the same shared resolver as both deck export paths. In particular,
  // runtime designation `_template_key` selects its own layout before the
  // persisted SlideDefinition and catalog fallbacks. This is intentionally
  // after the generated data/config merge: the forwarded preview snapshot is
  // the exact chapter-scoped data that export would render.
  const effectiveTemplateKey = runtimeEffectiveTemplateKey(data);
  const chapterTheme = effectiveTheme.theme;
  const [chapterMasterLayouts, layoutAssets] = await Promise.all([
    prisma.masterLayout.findMany({
      where: { chapterId, isArchived: false },
      select: { id: true, name: true, document: true },
    }),
    prisma.layoutAsset.findMany({
      where: { chapterId },
      select: { id: true, chapterId: true, filename: true, width: true, height: true },
    }),
  ]);
  if (
    slide.masterLayoutId &&
    !slide.appliedLayoutSnapshot &&
    !chapterMasterLayouts.some((layout) => layout.id === slide.masterLayoutId)
  ) {
    // Keep missing and foreign layouts indistinguishable, and never send a
    // foreign document or its assets to the renderer.
    return NextResponse.json({ error: "Master layout not found" }, { status: 404 });
  }
  // The query is chapter-scoped, but keep this boundary defensive as the
  // response becomes renderer input below. A foreign/misjoined mock or ORM
  // result must be indistinguishable from a missing layout asset.
  const chapterLayoutAssets = layoutAssets.filter((asset) => asset.chapterId === chapterId);
  const layoutResolution = resolveChapterSlideLayouts(
    {
      chapterId,
      isReferenceChapter: Boolean(chapter?.isReferenceChapter),
      pptLayoutOption: chapter?.pptLayoutOption,
      activeLayoutSnapshot: chapter?.activeLayoutSnapshot as MasterLayoutDocument | null,
      activeMasterLayoutId: chapter?.activeMasterLayoutId,
      slideDefs: [{
        slideKey,
        templateKey: slide.templateKey,
        effectiveTemplateKey,
        label: slide.label,
        masterLayoutId: slide.masterLayoutId,
        appliedLayoutSnapshot: slide.appliedLayoutSnapshot as MasterLayoutDocument | null,
      }],
      masterLayouts: chapterMasterLayouts.map((layout) => ({
        id: layout.id,
        name: layout.name,
        document: layout.document as MasterLayoutDocument,
      })),
    },
    chapterLayoutAssets,
    {
      chapterTheme,
      assetDimensions: buildLayoutAssetDimensions(chapterLayoutAssets),
    },
  );
  const resolvedDocument = layoutResolution.resolvedLayouts[slideKey];
  const referencedAssetIds = collectDocumentAssetIds(resolvedDocument)
    .filter((id) => !id.startsWith("_seed/"));
  const availableAssetIds = new Set(chapterLayoutAssets.map((asset) => asset.id));
  if (referencedAssetIds.some((id) => !availableAssetIds.has(id))) {
    return NextResponse.json({ error: "Layout asset not found" }, { status: 404 });
  }
  const previewPayload = attachChapterThemeToPayload(
    injectChapterLayouts({
      body: {
        slideKey,
        data,
        ...(customSlideDef ? { customSlideDef } : {}),
      },
      chapterId,
      isReferenceChapter: Boolean(chapter?.isReferenceChapter),
      resolution: {
        ...layoutResolution,
        linkedLayoutKeys: expandLinkedLayoutKeys(
          layoutResolution.linkedLayoutKeys,
          [slideKey],
        ),
      },
    }),
    buildChapterThemePayload(effectiveTheme),
    chapterLayoutAssets,
  );

  let previewRes: Response;
  try {
    previewRes = await fetch(`${PPT_SERVICE_URL}/preview-slide`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(previewPayload),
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

  const cardsWarning = statsCardsWarning([{slideKey: slide.slideKey, config: slide.config}]);
  if (cardsWarning) console.warn(cardsWarning);
  const png = await previewRes.arrayBuffer();
  return new NextResponse(png, {
    headers: {
      "Content-Type": "image/png",
      "Cache-Control": "private, max-age=300",
      ...(cardsWarning ? { 'X-Stats-Warnings': JSON.stringify([cardsWarning]) } : {}),
      ...(previewOf ? { 'x-preview-of': previewOf } : {}),
    },
  });
}

/**
 * Render an editor document without saving or applying it. The document is
 * intentionally supplied only to the in-memory ppt-service request: no
 * MasterLayout, Chapter or SlideDefinition mutation occurs on this path.
 */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ slideKey: string }> },
) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { slideKey } = await params;
  const body = await request.json().catch(() => null) as Record<string, unknown> | null;
  const chapterId = typeof body?.chapterId === "string" ? body.chapterId.trim() : "";
  const slideId = typeof body?.slideId === "string" ? body.slideId.trim() : "";
  if (!chapterId || !slideId || body?.previewMode !== "draft") {
    return NextResponse.json({ error: "Invalid draft preview request" }, { status: 400 });
  }
  const authorization = await authorizePptChapterAction(
    session,
    chapterId,
    "ppt.edit",
  );
  if (!authorization.ok) {
    return NextResponse.json({ error: authorization.error }, { status: authorization.status });
  }
  const proposedRoleMapping = body?.proposedRoleMapping;
  const newRole = body?.proposedNewRole !== undefined ? proposedNewRoleSchema.safeParse(body.proposedNewRole) : null;
  if (newRole && (!newRole.success || proposedRoleMapping !== undefined || Object.prototype.hasOwnProperty.call(body, "document"))) return NextResponse.json({ error: "Invalid new role template preview" }, { status: 400 });
  let mappingActor = authorization.actor;
  if (proposedRoleMapping !== undefined || newRole) {
    const roleAuthorization = await authorizeChapterAction(
      session,
      chapterId,
      "assignments.manage",
    );
    if (!roleAuthorization.ok) {
      return roleAuthorization.response;
    }
    if (
      roleAuthorization.actor.userId !== authorization.actor.userId ||
      roleAuthorization.actor.chapterId !== authorization.actor.chapterId ||
      roleAuthorization.actor.permissionRevision !== authorization.actor.permissionRevision
    ) {
      return NextResponse.json(
        { error: "Authorization changed. Refresh and retry." },
        { status: 409 },
      );
    }
    mappingActor = authorization.actor;
  }

  const hasDraftDocument = Object.prototype.hasOwnProperty.call(body, "document");
  const draft = hasDraftDocument
    ? masterLayoutDocumentSchema.safeParse(body.document)
    : null;
  if (hasDraftDocument && draft && !draft.success) {
    return NextResponse.json({ error: "Invalid layout document", details: draft.error.flatten() }, { status: 400 });
  }
  if (!hasDraftDocument && proposedRoleMapping === undefined && !newRole) {
    return NextResponse.json({ error: "Invalid layout document" }, { status: 400 });
  }
  // Browser URLs and filesystem paths are not an asset authorization model.
  // Draft media must use LayoutAsset IDs, which are scoped below.
  if (draft?.success && draft.data.elements.some((element) => element.type === "media" && (element.url || element.posterUrl))) {
    return NextResponse.json({ error: "Draft media must reference approved layout assets" }, { status: 400 });
  }

  const themePresetId = typeof body?.themePresetId === "string" ? body.themePresetId.trim() || null : null;
  let effectiveTheme: EffectiveChapterTheme;
  try {
    effectiveTheme = await resolveEffectiveChapterTheme(prisma, chapterId, themePresetId);
  } catch (error) {
    if (error instanceof ChapterThemePresetNotFoundError) {
      return NextResponse.json({ error: "Theme preset not found" }, { status: 404 });
    }
    throw error;
  }
  const chapterTheme = effectiveTheme.theme;
  const chapterThemePayload = buildChapterThemePayload(effectiveTheme);

  const [slide, chapter] = await Promise.all([
    prisma.slideDefinition.findFirst({
      where: { id: slideId, chapterId, slideKey },
      select: {
        copyOfSlideId: true,
        slideKey: true,
        slideType: true,
        isCustom: true,
        isArchived: true,
        templateKey: true,
        label: true,
        config: true,
        statsConfigVersion: true,
        masterLayoutId: true,
        appliedLayoutSnapshot: true,
      },
    }),
    prisma.chapter.findUnique({
      where: { id: chapterId },
      select: {
        isReferenceChapter: true,
        name: true,
        tagline: true,
        meetingDay: true,
        pptLayoutOption: true,
        activeLayoutSnapshot: true,
      },
    }),
  ]);
  if (!slide || !chapter) return NextResponse.json({ error: "Slide not found" }, { status: 404 });
  if (slide.copyOfSlideId) return NextResponse.json({ code: 'COPY_FOLLOWS_ORIGINAL', error: 'This slide follows its original. Edit and preview the original.' }, { status: 409 });

  const normalLayoutTemplateKey = slide.templateKey || SLIDE_TEMPLATE_MAP[slideKey] || "title_only";
  let slideTemplateKey = normalLayoutTemplateKey;
  if (newRole?.success) {
    try {
      const keys = newRole.data.mappings.map((row) => row.slideId);
      const [slides, owners] = await Promise.all([
        prisma.slideDefinition.findMany({ where: { chapterId, slideKey: { in: keys } }, select: { slideKey: true, slideType: true, isArchived: true } }),
        prisma.roleSlideMapping.findMany({ where: { chapterId, slideId: { in: keys } }, select: { slideId: true } }),
      ]);
      slideTemplateKey = validateNewRoleTemplatePreview(newRole.data, slideKey, slides, owners);
    } catch (error) {
      if (error instanceof StatsConfigError) return NextResponse.json({ code: error.code, error: error.code }, { status: error.status });
      if (error instanceof RoleSlideLinkError) return NextResponse.json({ error: error.message }, { status: error.status });
      return NextResponse.json({ error: "New role template preview unavailable" }, { status: 500 });
    }
  }
  let layoutSource = draft?.data ?? null;
  if (!layoutSource) {
    const chapterActiveSnapshot = resolveChapterLayoutSource({
      option: chapter.pptLayoutOption,
      activeSnapshot: (chapter.activeLayoutSnapshot ?? null) as MasterLayoutDocument | null,
    });
    // An applied snapshot is the published contract. Reading the editable
    // MasterLayout.document here would make a later Save change this preview
    // even when the editor never pressed Apply.
    let overrideDocument = (slide.appliedLayoutSnapshot ?? null) as MasterLayoutDocument | null;
    if (!overrideDocument && slide.masterLayoutId) {
      const override = await prisma.masterLayout.findUnique({
        where: { id: slide.masterLayoutId },
        select: { chapterId: true, document: true },
      });
      if (!override || override.chapterId !== chapterId) {
        return NextResponse.json({ error: "Master layout not found" }, { status: 404 });
      }
      overrideDocument = (override.document ?? null) as MasterLayoutDocument | null;
    }
    // Applied links are materialized at Apply time; catalog names are never
    // a runtime layout selector.
    layoutSource = resolveEffectiveLayout({
      slideOverrideDocument: overrideDocument,
      chapterActiveSnapshot,
    }).document;
  }

  const draftAssetIds = collectDocumentAssetIds(layoutSource).filter((id) => !id.startsWith("_seed/"));
  const themeAssetIds = chapterTheme
    ? [
        chapterTheme.bgAssetId,
        chapterTheme.headerAssetId,
        chapterTheme.footerAssetId,
        chapterTheme.logoAssetId,
        chapterTheme.logo2AssetId,
        ...(Array.isArray(chapterTheme.logos)
          ? (chapterTheme.logos as Array<{ assetId?: string }>).map((logo) => logo.assetId)
          : []),
      ].filter((id): id is string => Boolean(id))
    : [];
  const assetIds = [
    ...new Set([
      ...draftAssetIds,
      ...themeAssetIds,
      ...chapterThemeAssetIds(chapterThemePayload).filter((id) => !id.startsWith("_seed/")),
    ]),
  ];
  const assets = assetIds.length
    ? await prisma.layoutAsset.findMany({
        where: { id: { in: assetIds } },
        select: { id: true, chapterId: true, filename: true, width: true, height: true },
      })
    : [];
  const resolvedDraftAssetIds = new Set(assets.map((asset) => asset.id));
  if (
    draftAssetIds.some((id) => !resolvedDraftAssetIds.has(id)) ||
    assets.some((asset) => asset.chapterId !== chapterId)
  ) {
    // A caller cannot distinguish a missing asset from another chapter's asset.
    return NextResponse.json({ error: "Layout asset not found" }, { status: 404 });
  }

  let resolvedDocument = stampDocumentTemplateKey(layoutSource, slideTemplateKey);
  const isManagedDraft = Boolean(resolvedDocument?.meta?.managedLayout);
  // The reference chapter keeps its baked chrome in LEGACY; a BASE_LAYOUT theme composes for every chapter.
  if ((chapterTheme && (!chapter.isReferenceChapter || themeUsesBaseLayout(chapterTheme))) || isManagedDraft) {
    const slideConfig = (slide.config as Record<string, unknown> | null) ?? {};
    const docHasTimer = resolvedDocument?.elements.some(
      (element) => (element.type as string) === "timer" || element.id?.includes("timer"),
    ) ?? false;
    try {
      resolvedDocument = stampDocumentTemplateKey(
      mergeChapterThemeIntoDocument(
        resolvedDocument,
        chapterTheme,
        buildLayoutAssetDimensions(assets),
        { showTimer: !isManagedDraft && (Boolean(slideConfig.showTimer) || docHasTimer) },
      ),
      slideTemplateKey,
      );
    } catch (error) {
      if (!isManagedDraft) throw error;
      return NextResponse.json(
        { error: error instanceof Error ? error.message : "Adjust chapter branding to leave room for slide content." },
        { status: 400 },
      );
    }
  }

  let data: Record<string, unknown> = {};
  let customSlideDef: { template: string; label: string; fields: unknown[] } | null = null;
  if (newRole?.success) {
    // A role without holders produces no final designation slide. Render only
    // its owned effective template, with no member data or temporary role.
    // The sequence emits no slide without real holder units; preview only its
    // saved chrome on an empty frame, retaining the selected mapping key.
    customSlideDef = { template: slideTemplateKey === "sponsor_video_sequence" ? "title_only" : slideTemplateKey, label: slide.label, fields: [] };
  } else if (proposedRoleMapping !== undefined) {
    try {
      const generated = {
        slides: await buildReviewedDraftRoleMappingSlides({
          chapterId,
          actor: mappingActor,
          routeSlide: {
            slideKey: slide.slideKey,
            slideType: slide.slideType,
            isArchived: slide.isArchived,
            config: slide.config,
          },
          proposedRoleMapping,
        }),
      };
      applyGeneratedSlideDefinitionConfig(generated.slides, [slide], { centralStats: isStatsSlideKey(slide.slideKey) ? await getPlatformCentralStats() : undefined });
      if (isEmptyDesignationSlide(generated.slides, slideKey)) {
        return NextResponse.json({ error: "No active role holders" }, { status: 404 });
      }
      const generatedData = generated.slides[slideKey];
      if (generatedData && typeof generatedData === "object") data = generatedData;
    } catch (error) {
      if (error instanceof StatsConfigError) return NextResponse.json({ code: error.code, error: error.code }, { status: error.status });
      if (error instanceof RoleSlideLinkError) {
        return NextResponse.json(
          { error: error.message },
          { status: error.status },
        );
      }
      console.error("Reviewed role mapping preview failed", error);
      return NextResponse.json(
        { error: "Reviewed role mapping preview failed" },
        { status: 500 },
      );
    }
  } else if (slide.isCustom && slide.slideType !== "DESIGNATION" && slide.templateKey && !isStatsSlideKey(slide.slideKey)) {
    customSlideDef = { template: slide.templateKey, label: slide.label, fields: [] };
    data = (slide.config ?? {}) as Record<string, unknown>;
  } else {
    // A draft changes layout only. Its content must be the same factual,
    // chapter-scoped data path as a normal preview and a generated export.
    if (slide.isCustom && slide.templateKey) {
      customSlideDef = { template: slide.templateKey, label: slide.label, fields: [] };
    }
    try {
      const generated = await buildChapterGeneratedSlides(chapterId, {});
      applyGeneratedSlideDefinitionConfig(generated.slides, [slide], { centralStats: isStatsSlideKey(slide.slideKey) ? await getPlatformCentralStats() : undefined });
      if (isEmptyDesignationSlide(generated.slides, slideKey)) {
        return NextResponse.json({ error: "No active role holders" }, { status: 404 });
      }
      const generatedData = generated.slides[slideKey];
      if (generatedData && typeof generatedData === "object") data = generatedData;
    } catch (error) {
      if (error instanceof StatsConfigError) return NextResponse.json({ code: error.code, error: error.code }, { status: error.status });
      if (isStatsSlideKey(slide.slideKey) && !hasStatsCards(slide.slideKey, slide.config)) return NextResponse.json({ code: 'STATS_SOURCE_UNAVAILABLE', error: 'Stats could not be loaded' }, { status: 503 });
      // Keep the saved factual config fallback below. This path never reads
      // process-global ppt-service meeting data or fabricates members.
    }
    if (
      Object.keys(data).length === 0 &&
      slide.config &&
      typeof slide.config === "object" &&
      !Array.isArray(slide.config)
    ) {
      data = slide.config as Record<string, unknown>;
    }
  }
  if (!customSlideDef && slideTemplateKey === "welcome") {
    const nextMeetingIso = chapter.meetingDay ? getNextMeetingDate(chapter.meetingDay) : null;
    data = {
      ...data,
      title: (data.title as string) || "WELCOME TO",
      chapter_name: chapter.name?.trim() || "BNI Chapter",
      tagline: typeof chapter.tagline === "string" ? chapter.tagline : (data.tagline as string) || "",
      date: formatWelcomeSlideDate(nextMeetingIso ?? ""),
    };
  } else if (!customSlideDef && !data.title && !isStatsSlideKey(slide.slideKey)) {
    data = { ...data, title: slide.label };
  }
  let previewRes: Response;
  try {
    previewRes = await fetch(`${PPT_SERVICE_URL}/preview-slide`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(attachChapterThemeToPayload({
        slideKey,
        data,
        ...(customSlideDef ? { customSlideDef } : {}),
        chapter_id: chapterId,
        resolved_layouts: { [slideKey]: resolvedDocument },
        asset_lookup: buildLayoutAssetLookup(assets),
        previewMode: "draft",
        ...(proposedRoleMapping === undefined && !newRole
          ? { linked_layout_keys: [slideKey] }
          : {}),
      }, chapterThemePayload, assets)),
      signal: AbortSignal.timeout(130_000),
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return NextResponse.json({ error: `ppt-service unreachable: ${message}` }, { status: 502 });
  }
  if (!previewRes.ok) {
    return NextResponse.json({ error: await previewRes.text() }, { status: previewRes.status });
  }

  const cardsWarning = statsCardsWarning([{slideKey: slide.slideKey, config: slide.config}]);
  if (cardsWarning) console.warn(cardsWarning);
  return new NextResponse(await previewRes.arrayBuffer(), {
    headers: {
      "Content-Type": "image/png",
      "Cache-Control": "no-store",
      "X-Ppt-Preview-Mode": "draft",
      ...(cardsWarning ? { 'X-Stats-Warnings': JSON.stringify([cardsWarning]) } : {}),
      ...(newRole ? { "X-Ppt-Preview-Content": "unassigned-template", "X-Ppt-Preview-Template": slideTemplateKey } : {}),
    },
  });
}
