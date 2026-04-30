import type { MasterLayoutDocument, LayoutSlot, SlotKind } from "./master-layout";
import { SLIDE_W_INCHES, SLIDE_H_INCHES } from "./master-layout";
import { TEMPLATE_SLOT_SCHEMA, type TemplateKey } from "./template-slots";

// ============================================================================
// layout-defaults — Factory producing sensible MasterLayoutDocument starting
// points per templateKey. Reproduces an approximation of the current
// kronos_theme.pptx Layout 11 chrome (top + bottom red bands) so Phase B's
// seed migration can assign these to existing SlideDefinitions and produce
// visually-equivalent output. Admins refine in the editor.
//
// Refer to docs/plans/2026-04-29-ppt-master-slide-editor.md (Phase A1, B seed).
// ============================================================================

// Layout 11 chrome — extracted directly from kronos_theme.pptx (A2.5 seed).
// scripts/extract-layout-11.py reads the .pptx and pulls these positions,
// images, and bg.jpeg into public/static/seed-assets/. Numbers below are
// the actual EMU coordinates from the .pptx, converted to inches:
//
//   Header image (#growbeyond + BNI KRONOS): (0.246, 0.273, 12.841, 0.944)"
//   Footer image (red curve + hashtags + LT19 + countdown): (0, 6.413, 13.333, 1.087)"
//   Background fill: theme_background.jpeg (radiating lines, full-bleed)
//
// Header & footer images are extracted PNG bitmaps. Reproducing them as
// vector shapes would lose fidelity — using the actual artwork ensures the
// editor preview matches what python-pptx produces today byte-for-byte.

const SEED_ASSET_BG = "_seed/kronos-bg";
const SEED_ASSET_HEADER = "_seed/kronos-header";
const SEED_ASSET_FOOTER = "_seed/kronos-footer";

// Layout 11 chrome geometry (extracted from kronos_theme.pptx — DO NOT TUNE).
const CHROME_HEADER_BBOX = { x: 0.246, y: 0.273, w: 12.841, h: 0.944 };
const CHROME_FOOTER_BBOX = { x: 0, y: 6.413, w: 13.333, h: 1.087 };

// Body safe zone (inches). Slots default to within this area. Derived from
// chrome geometry: header bottom + 0.13 padding, footer top - 0.10 padding.
const SAFE_TOP = 1.35;
const SAFE_BOTTOM = 6.31;
const SAFE_LEFT = 0.5;
const SAFE_RIGHT = SLIDE_W_INCHES - 0.5; // 12.833

const SLATE_900 = "#0F172A";

// Brand fonts. The Python service ships Manrope-derived fonts under
// ppt-service/static/fonts/ — at A1 we don't yet enumerate them via the API
// (that comes with /api/fonts in this same PR). For the factory we pick
// "Calibri" as a safe widely-available default; admins can swap it.
const DEFAULT_FONT_FAMILY = "Calibri";

const titleFont = (overrides: Partial<{ size: number; color: string }> = {}) => ({
  family: DEFAULT_FONT_FAMILY,
  size: overrides.size ?? 32,
  weight: 700 as const,
  color: overrides.color ?? SLATE_900,
});

const bodyFont = (overrides: Partial<{ size: number; color: string }> = {}) => ({
  family: DEFAULT_FONT_FAMILY,
  size: overrides.size ?? 18,
  weight: 400 as const,
  color: overrides.color ?? SLATE_900,
});

// ── Chrome — faithful Layout 11 reproduction via extracted images ──────────
//
// The actual chrome (radiating-lines bg + header banner + footer artwork)
// ships as 3 seed assets bundled with the editor. Byte-equivalent to today's
// kronos_theme.pptx output until admin customizes.

function chromeElements(): MasterLayoutDocument["elements"] {
  return [
    {
      id: "chrome-header-image",
      type: "image",
      bbox: CHROME_HEADER_BBOX,
      assetId: SEED_ASSET_HEADER,
    },
    {
      id: "chrome-footer-image",
      type: "image",
      bbox: CHROME_FOOTER_BBOX,
      assetId: SEED_ASSET_FOOTER,
    },
  ];
}

// ── Slot factories ──────────────────────────────────────────────────────────

const photoGridSlot = (bbox: { x: number; y: number; w: number; h: number }): LayoutSlot => ({
  id: "slot-photo-grid",
  kind: "photo_grid",
  bbox,
  photoShape: "pill",
  cornerRadius: 0.25,
  gap: 0.2,
});

const titleSlot = (
  bbox: { x: number; y: number; w: number; h: number },
  size = 32,
): LayoutSlot => ({
  id: "slot-title",
  kind: "title",
  bbox,
  defaultFont: titleFont({ size }),
  align: "center",
});

const subtitleSlot = (bbox: { x: number; y: number; w: number; h: number }): LayoutSlot => ({
  id: "slot-subtitle",
  kind: "subtitle",
  bbox,
  defaultFont: bodyFont({ size: 20 }),
  align: "center",
});

const namesSlot = (bbox: { x: number; y: number; w: number; h: number }): LayoutSlot => ({
  id: "slot-names",
  kind: "names",
  bbox,
  defaultFont: bodyFont({ size: 22, color: SLATE_900 }),
  align: "center",
});

const bodySlot = (
  id: string,
  bbox: { x: number; y: number; w: number; h: number },
  size?: number,
): LayoutSlot => ({
  id,
  kind: "body",
  bbox,
  defaultFont: bodyFont(size !== undefined ? { size } : {}),
});

// `logo` is optional for every template — admins add it on the canvas if they
// want one. The default factory deliberately doesn't seed a logo slot so the
// initial layout stays clean; admins can drop one in via the editor.

// ── Per-templateKey slot layouts within the body safe zone ─────────────────

function defaultSlotsFor(templateKey: TemplateKey): LayoutSlot[] {
  const bodyW = SAFE_RIGHT - SAFE_LEFT;
  const bodyH = SAFE_BOTTOM - SAFE_TOP;

  switch (templateKey) {
    // Photo + name templates — photo grid spans the full body. The Python
    // photo arranger (templates_person.py:_MULTI_PERSON_LAYOUT) sizes photos
    // against the full body region, and names render *under each photo*
    // (per-card layout) — not in a separate band. Earlier we cut photo_grid
    // height to 70% to leave room for a names band below; that scaled photos
    // down to ~70% of their Python sizes. The names slot still exists for
    // typography defaults but its bbox overlaps photo_grid (it's invisible
    // sizing, used only as a font/color anchor for the per-photo name mock).
    case "multi_person":
    case "single_person":
    case "side_by_side":
    case "sponsor":
    case "visitor_welcome":
      return [
        photoGridSlot({
          x: SAFE_LEFT,
          y: SAFE_TOP,
          w: bodyW,
          h: bodyH,
        }),
        namesSlot({
          x: SAFE_LEFT,
          y: SAFE_TOP,
          w: bodyW,
          h: bodyH,
        }),
      ];

    case "presenter_card":
      return [
        photoGridSlot({
          x: SAFE_LEFT,
          y: SAFE_TOP,
          w: bodyW * 0.45,
          h: bodyH,
        }),
        namesSlot({
          x: SAFE_LEFT + bodyW * 0.5,
          y: SAFE_TOP + bodyH * 0.25,
          w: bodyW * 0.5,
          h: bodyH * 0.3,
        }),
        subtitleSlot({
          x: SAFE_LEFT + bodyW * 0.5,
          y: SAFE_TOP + bodyH * 0.6,
          w: bodyW * 0.5,
          h: bodyH * 0.2,
        }),
      ];

    case "champion":
      return [
        titleSlot(
          { x: SAFE_LEFT, y: SAFE_TOP, w: bodyW, h: bodyH * 0.15 },
          36,
        ),
        photoGridSlot({
          x: SAFE_LEFT + bodyW * 0.3,
          y: SAFE_TOP + bodyH * 0.18,
          w: bodyW * 0.4,
          h: bodyH * 0.5,
        }),
        namesSlot({
          x: SAFE_LEFT,
          y: SAFE_TOP + bodyH * 0.72,
          w: bodyW,
          h: bodyH * 0.28,
        }),
      ];

    // Stats / number templates
    case "stats":
      return [
        titleSlot({ x: SAFE_LEFT, y: SAFE_TOP, w: bodyW, h: bodyH * 0.2 }, 36),
        bodySlot("slot-body", {
          x: SAFE_LEFT,
          y: SAFE_TOP + bodyH * 0.25,
          w: bodyW,
          h: bodyH * 0.75,
        }),
      ];

    case "member_stats":
    case "person_stats":
      return [
        photoGridSlot({
          x: SAFE_LEFT,
          y: SAFE_TOP,
          w: bodyW * 0.4,
          h: bodyH * 0.7,
        }),
        namesSlot({
          x: SAFE_LEFT,
          y: SAFE_TOP + bodyH * 0.72,
          w: bodyW * 0.4,
          h: bodyH * 0.28,
        }),
        bodySlot("slot-body", {
          x: SAFE_LEFT + bodyW * 0.45,
          y: SAFE_TOP,
          w: bodyW * 0.55,
          h: bodyH,
        }),
      ];

    case "big_value":
      return [
        bodySlot(
          "slot-body",
          { x: SAFE_LEFT, y: SAFE_TOP, w: bodyW, h: bodyH },
          72,
        ),
      ];

    // Content / text templates
    case "welcome":
    case "text_content":
    case "ethics":
    case "core_values":
    case "speaker_rotation":
    case "image_slide":
    case "renewal_columns":
    case "investment_card":
      return [bodySlot("slot-body", { x: SAFE_LEFT, y: SAFE_TOP, w: bodyW, h: bodyH })];

    case "title_only":
      return [titleSlot({ x: SAFE_LEFT, y: SAFE_TOP, w: bodyW, h: bodyH }, 48)];

    case "i_have":
      return [
        titleSlot({ x: SAFE_LEFT, y: SAFE_TOP, w: bodyW, h: bodyH * 0.25 }, 36),
        bodySlot("slot-body", {
          x: SAFE_LEFT,
          y: SAFE_TOP + bodyH * 0.3,
          w: bodyW,
          h: bodyH * 0.7,
        }),
      ];

    // Bespoke (multi-body) templates — admin places + relabels
    case "weekly_presentation":
      // 2x2 grid of body regions in the safe zone
      return [
        bodySlot("slot-body-1", { x: SAFE_LEFT, y: SAFE_TOP, w: bodyW * 0.48, h: bodyH * 0.48 }),
        bodySlot("slot-body-2", {
          x: SAFE_LEFT + bodyW * 0.52,
          y: SAFE_TOP,
          w: bodyW * 0.48,
          h: bodyH * 0.48,
        }),
        bodySlot("slot-body-3", {
          x: SAFE_LEFT,
          y: SAFE_TOP + bodyH * 0.52,
          w: bodyW * 0.48,
          h: bodyH * 0.48,
        }),
        bodySlot("slot-body-4", {
          x: SAFE_LEFT + bodyW * 0.52,
          y: SAFE_TOP + bodyH * 0.52,
          w: bodyW * 0.48,
          h: bodyH * 0.48,
        }),
      ];

    case "referrals_testimonials":
      return [
        bodySlot("slot-body-1", { x: SAFE_LEFT, y: SAFE_TOP, w: bodyW * 0.48, h: bodyH }),
        bodySlot("slot-body-2", {
          x: SAFE_LEFT + bodyW * 0.52,
          y: SAFE_TOP,
          w: bodyW * 0.48,
          h: bodyH,
        }),
      ];

    // Tier C — chrome only, no content slots
    case "external_pptx":
    case "video":
    case "sponsor_video_sequence":
      return [];

    default: {
      // Exhaustiveness check at compile time
      const _exhaustive: never = templateKey;
      void _exhaustive;
      return [];
    }
  }
}

// ── Public factory ──────────────────────────────────────────────────────────

/**
 * Returns a default MasterLayoutDocument for the given templateKey,
 * approximating the current kronos_theme.pptx Layout 11 chrome and providing
 * sensible starting positions for the template's required slots.
 *
 * Phase B's seed migration calls this once per (chapter, templateKey) and
 * creates the `Default — <templateKey>` MasterLayout, then assigns existing
 * SlideDefinitions to it. Admins refine in the `/layouts` editor afterward.
 */
export function defaultLayoutDocument(templateKey: TemplateKey): MasterLayoutDocument {
  const slots = defaultSlotsFor(templateKey);

  // Sanity check: required-slot multiplicity must be satisfied.
  // (Catches mistakes in the per-template slot factories above.)
  const schema = TEMPLATE_SLOT_SCHEMA[templateKey];
  const counts: Partial<Record<SlotKind, number>> = {};
  for (const s of slots) counts[s.kind] = (counts[s.kind] ?? 0) + 1;
  for (const kind of new Set<SlotKind>(schema.required)) {
    const need = schema.required.filter((k) => k === kind).length;
    const have = counts[kind] ?? 0;
    if (have < need) {
      throw new Error(
        `defaultLayoutDocument(${templateKey}) produces ${have} ${kind} slot(s), schema requires ${need}`,
      );
    }
  }

  return {
    version: 1,
    size: { w: SLIDE_W_INCHES, h: SLIDE_H_INCHES, unit: "in" },
    background: { type: "image", assetId: SEED_ASSET_BG, fit: "cover" },
    elements: chromeElements(),
    slots,
  };
}

/** Default human-friendly name for a per-template default layout. */
export function defaultLayoutName(templateKey: TemplateKey): string {
  // Keep this stable — the seed migration uses it as the unique name per
  // (chapter, templateKey). Renaming after seeding would orphan the relation.
  return `Default — ${templateKey}`;
}
