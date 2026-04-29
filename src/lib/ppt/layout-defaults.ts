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

// Layout 11 chrome bands (inches).
// Header chrome: 0.0–1.21 (red band with #growbeyond + BNI KRONOS).
// Footer chrome: 6.41–7.50 (red band with hashtags + LT19 logo + countdown).
// These match SAFE_TOP/SAFE_BOTTOM derivations in ppt-service/theme.py.
const HEADER_BAND_BOTTOM_Y = 1.21;
const FOOTER_BAND_TOP_Y = 6.41;

// Body safe zone (inches). Slots default to within this area.
const SAFE_TOP = 1.35;
const SAFE_BOTTOM = 6.31;
const SAFE_LEFT = 0.5;
const SAFE_RIGHT = SLIDE_W_INCHES - 0.5; // 12.833

const BNI_RED = "#C8102E";
const WHITE = "#FFFFFF";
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

// ── Chrome (top + bottom red bands) ─────────────────────────────────────────
//
// Reproduces an approximation of Layout 11. The actual layout-11 image fill
// background (theme_background.jpeg) and detailed footer artwork is added
// later when the editor's asset library is live (admin uploads + assigns).

function chromeElements(): MasterLayoutDocument["elements"] {
  return [
    {
      id: "chrome-header-band",
      type: "rect",
      bbox: { x: 0, y: 0, w: SLIDE_W_INCHES, h: HEADER_BAND_BOTTOM_Y },
      fill: { type: "solid", color: BNI_RED },
    },
    {
      id: "chrome-header-text",
      type: "text",
      bbox: { x: 0.5, y: 0.4, w: SLIDE_W_INCHES - 1.0, h: 0.6 },
      text: "BNI KRONOS",
      font: { family: DEFAULT_FONT_FAMILY, size: 28, weight: 700, color: WHITE },
      align: "center",
      verticalAlign: "middle",
    },
    {
      id: "chrome-footer-band",
      type: "rect",
      bbox: {
        x: 0,
        y: FOOTER_BAND_TOP_Y,
        w: SLIDE_W_INCHES,
        h: SLIDE_H_INCHES - FOOTER_BAND_TOP_Y,
      },
      fill: { type: "solid", color: BNI_RED },
    },
    {
      id: "chrome-footer-hashtags",
      type: "text",
      bbox: { x: 0.5, y: FOOTER_BAND_TOP_Y + 0.2, w: SLIDE_W_INCHES - 1.0, h: 0.6 },
      text: "#KronosFirst  #OneKronos100Possibilities  #BondingtoBusiness",
      font: { family: DEFAULT_FONT_FAMILY, size: 14, weight: 500, color: WHITE },
      align: "center",
      verticalAlign: "middle",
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
    // Photo + name templates — photo grid takes upper 70% of body, names below.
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
          h: bodyH * 0.7,
        }),
        namesSlot({
          x: SAFE_LEFT,
          y: SAFE_TOP + bodyH * 0.72,
          w: bodyW,
          h: bodyH * 0.28,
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
    background: { type: "color", value: WHITE },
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
