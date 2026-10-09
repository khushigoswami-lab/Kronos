import type { MasterLayoutDocument } from "./master-layout";
import { resolveEffectiveLayout } from "./resolve-effective-layout";
import { resolveChapterLayoutSource } from "./layout-options";
import { collectDocumentAssetIds } from "./collect-document-asset-ids";
import { buildLayoutAssetLookup } from "./layout-asset-lookup";
import { isLayoutCompatible } from "./layout-compat";
import {
  mergeChapterThemeIntoDocument,
  type AssetDimensions,
  type ChapterThemeBrandFields,
} from "./chapter-theme-elements";
import { baseLayoutSettings, type ChapterThemeSettings } from "./chapter-theme-settings";
import { buildAppliedLayoutSnapshot } from "./managed-layout-publication";
import { SLIDE_TEMPLATE_MAP } from "@/lib/ppt-slides";
import type { PptLayoutOption } from "@prisma/client";
import { withOriginalLayouts } from './copy-follows-original.mjs';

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
// A chapter retains its existing rendered base until a layout is explicitly
// selected. An explicit per-slide MasterLayout or a non-blank chapter source
// still travels through this same resolver. Legacy reference documents keep
// their baked theme; opt-in managed documents compose through the same path.
// ============================================================================

export interface ChapterLayoutInjectionContext {
  chapterId: string | null;
  /** True for the baked-theme reference chapter (e.g. Kronos). */
  isReferenceChapter: boolean;
  /** Selected PPT layout option (undefined → treated as CUSTOM). */
  pptLayoutOption: PptLayoutOption | null | undefined;
  /** Published active-layout snapshot. */
  activeLayoutSnapshot: MasterLayoutDocument | null | undefined;
  /** Selected active MasterLayout, used when its snapshot is pending materialization. */
  activeMasterLayoutId?: string | null;
  /** Catalog rows needed for per-slide override resolution. */
  slideDefs: Array<{
    id?: string;
    chapterId?: string;
    copyOfSlideId?: string | null;
    slideKey: string;
    templateKey: string | null;
    /** Final template emitted by runtime generation, when it differs from the catalog row. */
    effectiveTemplateKey?: string | null;
    label: string;
    masterLayoutId: string | null;
    /** Immutable document captured when this layout was explicitly applied. */
    appliedLayoutSnapshot?: MasterLayoutDocument | null;
  }>;
  /** All non-archived chapter MasterLayouts (id → document). */
  masterLayouts: Array<{ id: string; name: string; document: MasterLayoutDocument }>;
}

export interface ChapterLayoutResolutionResult {
  resolvedLayouts: Record<string, MasterLayoutDocument | null>;
  assetLookup: Record<string, string>;
  /** Exact renderer _origin_id values with an explicit layout selection. */
  linkedLayoutKeys: string[];
}

export interface ResolveChapterSlideLayoutsOptions {
  /** Chapter Brand-panel theme; merged into non-reference and opt-in managed layouts. */
  chapterTheme?: ChapterThemeBrandFields | null;
  /** Asset width/height for logo aspect-ratio math during theme merge. */
  assetDimensions?: Record<string, AssetDimensions>;
}

/**
 * Resolve the effective layout document for every slideKey the way
 * /generate-bundle does: per-slide override → selected chapter source
 * (selected preset, or the active snapshot for CUSTOM) → blank. Catalog
 * names are only a template lookup while resolving a selected source; they
 * never create an implicit layout selection on their own.
 *
 * Non-reference layouts compose chapter branding. Opt-in managed layouts do
 * so for every chapter, including the reference chapter, while legacy
 * reference layouts retain their baked theme. Managed documents also resolve
 * their responsive geometry when no chapter theme exists.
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

/**
 * The renderer honors `_template_key` emitted by the role-mapping generator.
 * Keep that runtime value ahead of the persisted and catalog fallbacks without
 * attempting to infer a role, member, or mapping in this shared resolver.
 */
export function resolveEffectiveTemplateKey(input: {
  slideKey: string;
  effectiveTemplateKey?: string | null;
  templateKey?: string | null;
}): string | null {
  const runtime = input.effectiveTemplateKey?.trim();
  if (runtime) return runtime;
  const persisted = input.templateKey?.trim();
  if (persisted) return persisted;
  return SLIDE_TEMPLATE_MAP[input.slideKey] || null;
}

/** Extract a generated renderer template without trusting or inferring bindings. */
export function runtimeEffectiveTemplateKey(value: unknown): string | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const template = (value as Record<string, unknown>)._template_key;
  return typeof template === "string" && template.trim() ? template.trim() : null;
}

/**
 * Origin ids may include generated overflow suffixes. The base SlideDefinition
 * owns the explicit layout link, so the renderer gets that same link for each
 * concrete derived origin it will emit.
 */
export function expandLinkedLayoutKeys(
  linkedLayoutKeys: readonly string[],
  originIds: readonly string[],
): string[] {
  const linkedBase = new Set(linkedLayoutKeys);
  const output = new Set(linkedLayoutKeys);
  for (const originId of originIds) {
    const baseKey = originId.replace(/__\d+$/, '');
    if (linkedBase.has(baseKey)) output.add(originId);
  }
  return [...output];
}

/**
 * BASE_LAYOUT only: the document a slide renders from when its definition's master is overridden
 * by the theme. The target master's CURRENT document, snapshotted exactly the way Apply snapshots
 * it. A missing / archived / other-chapter target (not in `layoutById`) or an unusable document
 * ignores the override.
 */
function layoutOverrideDocument(
  masterLayoutId: string | null,
  settings: ChapterThemeSettings | null,
  layoutById: Map<string, MasterLayoutDocument>,
): MasterLayoutDocument | null {
  if (!settings || !masterLayoutId) return null;
  const targetId = settings.layoutOverrides[masterLayoutId];
  if (!targetId) return null;
  const target = layoutById.get(targetId);
  if (!target) {
    console.warn(
      `[chapter-layout-injection] layout override ${masterLayoutId} -> ${targetId} ignored: target is not a live master layout of this chapter`,
    );
    return null;
  }
  try {
    return buildAppliedLayoutSnapshot(target);
  } catch (error) {
    console.warn(
      `[chapter-layout-injection] layout override ${masterLayoutId} -> ${targetId} ignored: ${error instanceof Error ? error.message : "invalid layout"}`,
    );
    return null;
  }
}

export function resolveChapterSlideLayouts(
  ctx: ChapterLayoutInjectionContext,
  assetRows: Array<{ id: string; chapterId: string; filename: string }>,
  options?: ResolveChapterSlideLayoutsOptions,
): ChapterLayoutResolutionResult {
  const layoutById = new Map(ctx.masterLayouts.map((l) => [l.id, l.document]));
  // Everything BASE_LAYOUT-specific below keys off this; null (LEGACY) takes no new code path.
  const baseLayout = baseLayoutSettings(options?.chapterTheme?.settings);
  const chapterSource = resolveChapterLayoutSource({
    option: ctx.pptLayoutOption ?? null,
    activeSnapshot:
      ctx.activeLayoutSnapshot ??
      (ctx.activeMasterLayoutId
        ? (layoutById.get(ctx.activeMasterLayoutId) ?? null)
        : null),
  });

  const resolvedLayouts: Record<string, MasterLayoutDocument | null> = {};
  const linkedLayoutKeys: string[] = [];
  const effectiveDefs = withOriginalLayouts(ctx.slideDefs);
  for (const def of effectiveDefs) {
    const template = resolveEffectiveTemplateKey(def);
    // An applied snapshot is the published contract. The mutable MasterLayout
    // document remains a migration-compatible fallback only for legacy rows
    // that have a link but have not yet been materialized.
    const explicitOverride =
      layoutOverrideDocument(def.masterLayoutId, baseLayout, layoutById) ??
      def.appliedLayoutSnapshot ??
      (def.masterLayoutId ? (layoutById.get(def.masterLayoutId) ?? null) : null);
    const hasSelectedChapterSource = Boolean(chapterSource);

    // Inventory/catalog layouts are not selections. Every untouched chapter,
    // including a non-reference chapter, keeps its existing baked output.
    // A legacy name match can only help find the template for a selected
    // active/preset source below.
    if (!explicitOverride && !hasSelectedChapterSource) {
      resolvedLayouts[def.slideKey] = null;
      continue;
    }

    const result = resolveEffectiveLayout({
      slideOverrideDocument: explicitOverride,
      chapterActiveSnapshot: chapterSource,
    });
    const document = stampDocumentTemplateKey(result.document, template);
    if (document && !isLayoutCompatible(template, document)) {
      console.warn(
        `[chapter-layout-injection] linked layout for ${def.slideKey} ignored: ${template ?? "unknown"} cannot render ${document.templateKey ?? "an untyped"} layout`,
      );
      resolvedLayouts[def.slideKey] = null;
      continue;
    }
    resolvedLayouts[def.slideKey] = document;
    if (explicitOverride || hasSelectedChapterSource) {
      linkedLayoutKeys.push(def.slideKey);
    }
  }

  const theme = options?.chapterTheme;
  const hasManagedLayout = Object.values(resolvedLayouts).some(
    (document) => Boolean(document?.meta?.managedLayout),
  );
  // The reference chapter keeps its baked LEGACY chrome; a BASE_LAYOUT theme replaces that chrome
  // for every chapter, so the skip does not apply to it.
  const composeTheme = Boolean(theme) && (!ctx.isReferenceChapter || baseLayout !== null);
  if (composeTheme || hasManagedLayout) {
    const dims = options?.assetDimensions ?? {};
    const templateBySlideKey = new Map(
      effectiveDefs.map((d) => [
        d.slideKey,
        d.templateKey || SLIDE_TEMPLATE_MAP[d.slideKey] || null,
      ]),
    );
    for (const slideKey of Object.keys(resolvedLayouts)) {
      const document = resolvedLayouts[slideKey];
      const isManagedLayout = Boolean(document?.meta?.managedLayout);
      if (!isManagedLayout && !composeTheme) continue;
      // Per-slide showTimer config is not available on this path; pass false
      // and let mergeChapterThemeIntoDocument honor docHasTimer / theme.timerEnabled.
      const merged = mergeChapterThemeIntoDocument(
        document,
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

  return { resolvedLayouts, assetLookup, linkedLayoutKeys };
}

/**
 * Inject chapter identity + resolved layouts into the generate-full payload.
 * Returns a NEW body object (the input is not mutated). Every unselected
 * chapter remains untouched; an explicit layout selection injects the same
 * identity, layouts, and linked origin keys for all chapters.
 */
export function injectChapterLayouts(input: {
  body: Record<string, unknown>;
  chapterId: string | null;
  isReferenceChapter: boolean;
  resolution: ChapterLayoutResolutionResult;
}): Record<string, unknown> {
  const { body, chapterId, resolution } = input;
  if (!chapterId) return body;
  const hasResolvedLayout = Object.values(resolution.resolvedLayouts).some(Boolean);
  if (resolution.linkedLayoutKeys.length === 0 && !hasResolvedLayout) return body;

  const out: Record<string, unknown> = { ...body };
  out.chapter_id = chapterId;
  if (Object.keys(resolution.resolvedLayouts).length > 0) {
    out.resolved_layouts = resolution.resolvedLayouts;
  }
  if (Object.keys(resolution.assetLookup).length > 0) {
    out.asset_lookup = resolution.assetLookup;
  }
  if (resolution.linkedLayoutKeys.length > 0) {
    out.linked_layout_keys = resolution.linkedLayoutKeys;
  }
  return out;
}
