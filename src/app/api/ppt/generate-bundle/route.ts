/**
 * POST /api/ppt/generate-bundle
 *
 * Same payload as `POST /api/ppt?action=generate-full`, but the response is a
 * zip bundle containing the generated main.pptx plus each external-pptx slide's
 * linked member deck under `presentations/<slide_id>.pptx`. If no slides carry
 * an external pptx upload, the response falls back to a plain .pptx (identical
 * UX to the existing generate-full download).
 *
 * Bundle assembly lives in `src/lib/ppt/bundle.ts` and is shared with
 * `/api/ppt/auto-generate`.
 */

import { NextRequest, NextResponse } from "next/server";
import {
  buildBundleResponse,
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
import { resolveEffectiveLayout } from "@/lib/ppt/resolve-effective-layout";
import type { MasterLayoutDocument } from "@/lib/ppt/master-layout";
import { mergeChapterThemeIntoDocument } from "@/lib/ppt/chapter-theme-elements";
import {
  buildLayoutAssetLookup,
  buildLayoutAssetDimensions,
} from "@/lib/ppt/layout-asset-lookup";
import { collectDocumentAssetIds } from "@/lib/ppt/collect-document-asset-ids";
import {
  assertPptGenerationAllowed,
  logPptGeneration,
  PptGenerationRateLimitError,
} from "@/lib/ppt/generation-limits-service";

const PPT_SERVICE_URL = process.env.PPT_SERVICE_URL || "http://127.0.0.1:5051";

export const runtime = "nodejs";
export const maxDuration = 300;

export async function POST(request: NextRequest) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  // Enrich body.enabled against the SlideDefinition catalog before forwarding
  // (Task C10 follow-up). Stale meeting-data.json from the manual /ppt-builder
  // ships `enabled: {}`, which Python's should_render_slide treats as legacy
  // "render-all" — disabled SlideDefinition rows leak through. By populating
  // every catalog slide_id with its persisted isEnabled, we force Python into
  // strict mode AND tell it explicitly which slides to skip.
  //
  // We swallow DB errors here so a broken Prisma connection doesn't break the
  // generate path — the ppt-service legacy fallback in should_render_slide()
  // remains as deep defense.
  //
  // M27: hoist slideDefs out of the try-block so the post-walk
  // isInterleaveOnlySlide pass below can iterate the same catalog. If the DB
  // read fails we fall through with `slideDefs = []` and the post-walk skip
  // becomes a no-op — Python's M26 null-guard still suppresses the empty
  // `power_slots` shape (defense-in-depth).
  let slideDefs: Array<{
    slideKey: string;
    isEnabled: boolean;
    templateKey: string | null;
    label: string;
    config: unknown;
    masterLayoutId: string | null;
  }> = [];
  // Chapter branding (MR-E, 2026-07-10): resolved layout documents per slide.
  // Fetched here alongside the existing chapter query so we can build
  // resolved_layouts / asset_lookup for the Python payload in one DB round-trip.
  let chapterId: string | null = null;
  let chapterActiveSnapshot: MasterLayoutDocument | null = null;
  const resolvedLayouts: Record<string, MasterLayoutDocument | null> = {};
  const assetLookup: Record<string, string> = {};

  try {
    const chapter = await prisma.chapter.findFirst({
      where: { status: "ACTIVE" },
      select: {
        id: true,
        activeLayoutSnapshot: true,
      },
    });
    if (chapter) {
      chapterId = chapter.id;
      chapterActiveSnapshot = (chapter.activeLayoutSnapshot ?? null) as MasterLayoutDocument | null;

      slideDefs = await prisma.slideDefinition.findMany({
        where: { chapterId: chapter.id },
        select: {
          slideKey: true,
          isEnabled: true,
          templateKey: true,
          label: true,
          config: true,
          masterLayoutId: true,
        },
      });

      // Fetch per-slide override documents for any slide that has a masterLayoutId.
      const overrideIds = [...new Set(
        slideDefs
          .map((d) => d.masterLayoutId)
          .filter((id): id is string => Boolean(id)),
      )];
      const allMasterLayouts = await prisma.masterLayout.findMany({
        where: { isArchived: false },
        select: { id: true, name: true, document: true },
      });
      const overrideMap = Object.fromEntries(
        allMasterLayouts.map((l) => [l.id, l.document as MasterLayoutDocument]),
      );

      // Build resolved_layouts keyed by slideKey (used as origin_id in Python).
      for (const def of slideDefs) {
        const slideMasterId = def.masterLayoutId;
        let overrideDoc = slideMasterId ? overrideMap[slideMasterId] ?? null : null;
        if (!overrideDoc) {
          const match = allMasterLayouts.find(
            (m) =>
              m.name.toLowerCase().includes(def.slideKey.toLowerCase()) ||
              m.name.toLowerCase().includes((def.templateKey ?? def.slideKey).toLowerCase()) ||
              m.name.toLowerCase().includes((def.label ?? def.slideKey).toLowerCase()),
          );
          if (match) overrideDoc = match.document as MasterLayoutDocument;
        }
        const result = resolveEffectiveLayout({
          slideOverrideDocument: overrideDoc,
          chapterActiveSnapshot,
        });
        resolvedLayouts[def.slideKey] = result.document;
      }

      // Chapter branding: merge the chapter's Brand-panel theme (logo/header/
      // footer/background uploads, saved via ChapterTheme) into every
      // resolved document as synthetic elements, so it actually renders
      // through render_chrome instead of just sitting in the DB unused.
      // Isolated in its own try/catch — a failure here (or a Prisma client
      // that doesn't know about ChapterTheme/LayoutAsset yet) must not take
      // down the enabled-dict enrichment below, matching this route's
      try {
        let chapterTheme = await prisma.chapterTheme.findUnique({ where: { chapterId: chapter.id } });
        if (!chapterTheme || (!chapterTheme.bgAssetId && !chapterTheme.logoAssetId && !chapterTheme.headerAssetId && !chapterTheme.footerAssetId)) {
          const fallbackTheme = await prisma.chapterTheme.findFirst({
            where: {
              OR: [
                { bgAssetId: { not: null } },
                { logoAssetId: { not: null } },
                { headerAssetId: { not: null } },
                { footerAssetId: { not: null } },
              ],
            },
          });
          if (fallbackTheme) chapterTheme = fallbackTheme;
        }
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
          ...new Set([
            ...Object.values(resolvedLayouts).flatMap((doc) => collectDocumentAssetIds(doc)),
            ...themeAssetIds,
          ]),
        ];
        const referencedAssets = referencedAssetIds.length
          ? await prisma.layoutAsset.findMany({
              where: { id: { in: referencedAssetIds } },
              select: { id: true, chapterId: true, filename: true, width: true, height: true },
            })
          : [];
        Object.assign(assetLookup, buildLayoutAssetLookup(referencedAssets));
        const assetDimensions = buildLayoutAssetDimensions(referencedAssets);

        if (chapterTheme) {
          for (const slideKey of Object.keys(resolvedLayouts)) {
            const slideDef = slideDefs.find((s) => s.slideKey === slideKey);
            const slideConfig = (slideDef?.config as Record<string, unknown> | null) ?? {};
            const docHasTimer = resolvedLayouts[slideKey]?.elements?.some((e: { type?: string; id?: string }) => (e.type as string) === "timer" || e.id?.includes("timer")) ?? false;
            const slideShowTimer = Boolean(slideConfig.showTimer) || docHasTimer;
            resolvedLayouts[slideKey] = mergeChapterThemeIntoDocument(
              resolvedLayouts[slideKey],
              chapterTheme,
              assetDimensions,
              { showTimer: slideShowTimer },
            );
          }
        }
      } catch (e) {
        console.warn("[generate-bundle] asset lookup & theme enrichment skipped:", e);
      }

      if (body && typeof body === "object" && !Array.isArray(body)) {
        // M12 (C25/C26): flip image_slide / video DATA_DRIVEN slides to
        // disabled when their config has no uploaded asset. Body's `slides`
        // map (from the /ppt-builder UI) wins over saved config.
        const bodySlides =
          ((body as Record<string, unknown>).slides as Record<string, unknown> | undefined) ?? {};
        const effectiveDefs = slideDefs.map((def) => {
          const liveSlide = bodySlides[def.slideKey];
          const cfg =
            liveSlide && typeof liveSlide === "object" && !Array.isArray(liveSlide) &&
            Object.keys(liveSlide as Record<string, unknown>).length > 0
              ? liveSlide
              : def.config;
          const skipFromDeck = slideHasMissingRequiredAsset(def.slideKey, def.templateKey, cfg);
          return {
            slideKey: def.slideKey,
            isEnabled: applyDiamondClubPayloadVisibility(
              def.slideKey,
              def.isEnabled && !skipFromDeck,
              liveSlide,
            ),
          };
        });
        (body as Record<string, unknown>).enabled = buildEnabledDict(
          effectiveDefs,
          (body as Record<string, unknown>).enabled,
        );
      }
    }
  } catch (e) {
    console.warn("[generate-bundle] enabled-dict enrichment skipped:", e);
  }

  // Bake relative hyperlinks into external_pptx slides and collect the
  // slug → absolute-source-path map for the bundler.
  const externalMap = prepareExternalPptxPayload(body);

  // After that mutation, rewrite /uploads/... → absolute filesystem paths
  // so ppt-service can open them.
  body = resolveAssetPathsDeep(body);

  // Round 7 M27 (C34/C36 regression after M26 narrowed M21):
  // Re-suppress standalone deck rendering of interleave-only slides AFTER the
  // asset-resolution walker has already traversed their configs. By the time
  // we reach this point, the walker has rewritten any `/uploads/...` strings
  // inside `slide_46a_power_slots.power_slots[].media_path` (and FFF) to
  // absolute paths so Python can embed them. Flipping `enabled[slideKey]` to
  // false here only affects Python's deck-emit decision in
  // should_render_slide() — the bytes are already encoded into the payload.
  //
  // Why post-walk and not via skipFromDeck above: M26 (C41) found that
  // computing skipFromDeck=true at enabled-dict time broke media embedding
  // for the 5 power-slot items. The post-walk approach gets us both —
  // embedding works AND blank standalones don't ship.
  if (body && typeof body === "object" && !Array.isArray(body)) {
    const enabled = (body as Record<string, unknown>).enabled;
    if (enabled && typeof enabled === "object" && !Array.isArray(enabled)) {
      for (const def of slideDefs) {
        if (isInterleaveOnlySlide(def.slideKey, def.templateKey)) {
          (enabled as Record<string, boolean>)[def.slideKey] = false;
        }
      }
    }
  }

  // Chapter branding (MR-E): inject chapter identity + resolved chrome into
  // the Python payload. KRONOS_CHAPTER_ID tells Python to keep using
  // kronos_theme.pptx for Kronos's own chapter (resolve_theme_path exemption).
  const kronosChapterId = process.env.KRONOS_CHAPTER_ID ?? null;
  if (body && typeof body === "object" && !Array.isArray(body)) {
    const b = body as Record<string, unknown>;
    if (chapterId) b.chapter_id = chapterId;
    if (kronosChapterId) b.kronos_chapter_id = kronosChapterId;
    if (Object.keys(resolvedLayouts).length > 0) b.resolved_layouts = resolvedLayouts;
    if (Object.keys(assetLookup).length > 0) b.asset_lookup = assetLookup;
  }

  if (chapterId) {
    try {
      await assertPptGenerationAllowed(chapterId);
    } catch (err) {
      if (err instanceof PptGenerationRateLimitError) {
        return NextResponse.json(
          { error: err.message, counts: err.counts },
          { status: 429 },
        );
      }
      throw err;
    }
  }

  const genRes = await fetch(`${PPT_SERVICE_URL}/generate-full`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

  if (!genRes.ok) {
    const text = await genRes.text().catch(() => "");
    return NextResponse.json(
      { error: `ppt-service returned ${genRes.status}`, detail: text.slice(0, 500) },
      { status: 502 },
    );
  }

  const gen = (await genRes.json()) as { filename?: string; error?: string };
  if (gen.error) {
    return NextResponse.json({ error: gen.error }, { status: 500 });
  }
  const filename = gen.filename;
  if (typeof filename !== "string" || !filename.endsWith(".pptx")) {
    return NextResponse.json({ error: "ppt-service did not return a .pptx filename" }, { status: 502 });
  }

  const mainRes = await fetch(`${PPT_SERVICE_URL}/static/downloads/${filename}`);
  if (!mainRes.ok) {
    return NextResponse.json(
      { error: `Failed to fetch generated pptx (${mainRes.status})` },
      { status: 502 },
    );
  }
  const mainBuf = Buffer.from(await mainRes.arrayBuffer());

  if (chapterId) {
    await logPptGeneration(chapterId, "generate-bundle");
  }

  return buildBundleResponse(filename, mainBuf, externalMap);
}
