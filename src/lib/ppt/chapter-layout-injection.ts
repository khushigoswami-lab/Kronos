import type { MasterLayoutDocument } from "./master-layout";
import { resolveEffectiveLayout } from "./resolve-effective-layout";
import { resolveChapterLayoutSource } from "./layout-options";
import { collectDocumentAssetIds } from "./collect-document-asset-ids";
import { buildLayoutAssetLookup } from "./layout-asset-lookup";
import {
  mergeChapterThemeIntoDocument,
  type AssetDimensions,
  type ChapterThemeBrandFields,
} from "./chapter-theme-elements";
import { SLIDE_TEMPLATE_MAP } from "@/lib/ppt-slides";
import type { PptLayoutOption } from "@prisma/client";

// ============================================================================
// chapter-layout-injection — shared layout resolution + payload injection for
// the one-click /api/ppt/auto-generate deck flow.
//
// /generate-bundle and /preview-slide already resolve per-slide effective
// MasterLayout documents (override → chapter source) and ship them to
// ppt-service as `resolved_layouts` + `asset_lookup`. The auto-generate path
// did not — so the deck it produced ignored the chapter's selected PPT
// Layout Option. This module closes that gap with the SAME primitives
// (resolveEffectiveLayout + resolveChapterLayoutSource) so both deck paths
// resolve identically.
//
// Kronos exemption: when the chapter IS the Kronos chapter
// (chapter_id === KRONOS_CHAPTER_ID), the payload is left untouched —
// ppt-service keeps kronos_theme.pptx and skips chrome for that chapter, and
// the one-click deck output stays byte-identical to pre-feature behavior.
// Non-Kronos chapters get the injected identity + layouts so the selected
// layout option renders. Theme merge (logo/header/footer/bg) is also skipped
// for Kronos so it never fights the baked theme.
// ============================================================================

export interface ChapterLayoutInjectionContext {
  chapterId: string | null;
  kronosChapterId: string | null;
  /** Selected PPT layout option (undefined → treated as CUSTOM). */
  pptLayoutOption: PptLayoutOption | null | undefined;
  /** Published active-layout snapshot. */
  activeLayoutSnapshot: MasterLayoutDocument | null | undefined;
  /** Catalog rows needed for per-slide override resolution. */
  slideDefs: Array<{
    slideKey: string;
    templateKey: string | null;
    label: string;
    masterLayoutId: string | null;
  }>;
  /** All non-archived chapter MasterLayouts (id → document). */
  masterLayouts: Array<{ id: string; name: string; document: MasterLayoutDocument }>;
}

export interface ChapterLayoutResolutionResult {
  resolvedLayouts: Record<string, MasterLayoutDocument | null>;
  assetLookup: Record<string, string>;
}

export interface ResolveChapterSlideLayoutsOptions {
  /** Chapter Brand-panel theme; merged into each resolved layout for non-Kronos chapters. */
  chapterTheme?: ChapterThemeBrandFields | null;
  /** Asset width/height for logo aspect-ratio math during theme merge. */
  assetDimensions?: Record<string, AssetDimensions>;
}

/**
 * Resolve the effective layout document for every slideKey the way
 * /generate-bundle does: per-slide override (incl. name-based fallback
 * match) → chapter source (selected preset, or the active snapshot for
 * CUSTOM) → blank.
 *
 * When `options.chapterTheme` is provided and the chapter is not Kronos,
 * each resolved document is enriched via `mergeChapterThemeIntoDocument`
 * (same path preview uses) before asset_lookup is built.
 */
/**
 * Stamp slide templateKey onto a resolved layout document when missing.
 * ppt-service `render_chrome` uses `doc.templateKey === "welcome"` to skip
 * MasterLayout chrome that would double-paint baked kronos_theme layout 11.
 */
export function stampDocumentTemplateKey(
  doc: MasterLayoutDocument | null,
  templateKey: string | null | undefined,
): MasterLayoutDocument | null {
  if (!doc || !templateKey) return doc;
  if (doc.templateKey) return doc;
  return { ...doc, templateKey };
}

export function resolveChapterSlideLayouts(
  ctx: ChapterLayoutInjectionContext,
  assetRows: Array<{ id: string; chapterId: string; filename: string }>,
  options?: ResolveChapterSlideLayoutsOptions,
): ChapterLayoutResolutionResult {
  const chapterSource = resolveChapterLayoutSource({
    option: ctx.pptLayoutOption ?? null,
    activeSnapshot: ctx.activeLayoutSnapshot ?? null,
  });

  const layoutById = new Map(ctx.masterLayouts.map((l) => [l.id, l.document]));
  const layoutByName = ctx.masterLayouts;

  const resolvedLayouts: Record<string, MasterLayoutDocument | null> = {};
  for (const def of ctx.slideDefs) {
    const template = def.templateKey || SLIDE_TEMPLATE_MAP[def.slideKey] || null;
    let overrideDoc = def.masterLayoutId
      ? (layoutById.get(def.masterLayoutId) ?? null)
      : null;
    if (!overrideDoc) {
      const match = layoutByName.find((m) => {
        const docTmpl = (m.document as any)?.templateKey;
        const nameLower = m.name.toLowerCase();
        if (template) {
          if (docTmpl && String(docTmpl).toLowerCase() === template.toLowerCase()) return true;
          if (nameLower === `default — ${template}`.toLowerCase() || nameLower === template.toLowerCase()) return true;
        }
        if (nameLower === `default — ${def.slideKey}`.toLowerCase() || nameLower === def.slideKey.toLowerCase()) return true;
        if (def.label && (nameLower === `default — ${def.label}`.toLowerCase() || nameLower === def.label.toLowerCase())) return true;
        return false;
      });
      if (match) overrideDoc = match.document;
    }
    const result = resolveEffectiveLayout({
      slideOverrideDocument: overrideDoc,
      chapterActiveSnapshot: chapterSource,
    });
    resolvedLayouts[def.slideKey] = stampDocumentTemplateKey(result.document, template);
  }

  const isKronos =
    Boolean(ctx.chapterId) &&
    Boolean(ctx.kronosChapterId) &&
    ctx.chapterId === ctx.kronosChapterId;

  const theme = options?.chapterTheme;
  if (theme && !isKronos) {
    const dims = options?.assetDimensions ?? {};
    const templateBySlideKey = new Map(
      ctx.slideDefs.map((d) => [
        d.slideKey,
        d.templateKey || SLIDE_TEMPLATE_MAP[d.slideKey] || null,
      ]),
    );
    for (const slideKey of Object.keys(resolvedLayouts)) {
      // Per-slide showTimer config is not available on this path; pass false
      // and let mergeChapterThemeIntoDocument honor docHasTimer / theme.timerEnabled.
      const merged = mergeChapterThemeIntoDocument(
        resolvedLayouts[slideKey],
        theme,
        dims,
        { showTimer: false },
      );
      resolvedLayouts[slideKey] = stampDocumentTemplateKey(
        merged,
        templateBySlideKey.get(slideKey),
      );
    }
  }

  // Rebuild after theme merge so logo/header/footer/bg asset ids are included
  // (seed assets are always added inside buildLayoutAssetLookup).
  const referencedAssetIds = new Set<string>();
  for (const doc of Object.values(resolvedLayouts)) {
    for (const id of collectDocumentAssetIds(doc)) referencedAssetIds.add(id);
  }
  const assetLookup = buildLayoutAssetLookup(
    assetRows.filter((a) => referencedAssetIds.has(a.id)),
  );

  return { resolvedLayouts, assetLookup };
}

/**
 * Inject chapter identity + resolved layouts into the generate-full payload.
 * Returns a NEW body object (the input is not mutated). Leaves the body
 * untouched when the chapter is the Kronos chapter (see module header).
 */
export function injectChapterLayouts(input: {
  body: Record<string, unknown>;
  chapterId: string | null;
  kronosChapterId: string | null;
  resolution: ChapterLayoutResolutionResult;
}): Record<string, unknown> {
  const { body, chapterId, kronosChapterId, resolution } = input;
  const isKronos =
    Boolean(chapterId) && Boolean(kronosChapterId) && chapterId === kronosChapterId;
  if (!chapterId || isKronos) return body;

  const out: Record<string, unknown> = { ...body };
  out.chapter_id = chapterId;
  if (kronosChapterId) out.kronos_chapter_id = kronosChapterId;
  if (Object.keys(resolution.resolvedLayouts).length > 0) {
    out.resolved_layouts = resolution.resolvedLayouts;
  }
  if (Object.keys(resolution.assetLookup).length > 0) {
    out.asset_lookup = resolution.assetLookup;
  }
  return out;
}
