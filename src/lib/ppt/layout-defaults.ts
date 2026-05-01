import type { MasterLayoutDocument } from "./master-layout";
import { SLIDE_W_INCHES, SLIDE_H_INCHES } from "./master-layout";
import type { TemplateKey } from "./template-slots";

// ============================================================================
// layout-defaults — Factory producing blank-canvas MasterLayoutDocuments per
// templateKey.
//
// Pivoted away from per-template "Python-faithful" pre-positioned slots
// (see git history: MR !103, !110 etc.) — chasing python-pptx's organic
// edge cases (video modes, dynamic stat counts, fit-font ladders) was
// fighting the schema at every step. The factory now produces a *blank*
// canvas: just the kronos chrome (background image + header + footer)
// with no positioned slots.
//
// Admins build each layout themselves in /layouts — drop a text box,
// pick a canonical Field name from the dropdown (`title`, `name`,
// `photo`, `company`, etc. per TEMPLATE_FIELDS), position it, save.
// Phase B's Python cutover reads slot.name to fill data — no
// byte-equivalence requirement.
//
// The bootstrap endpoint still seeds 26 rows (one per templateKey) so
// admins see "Default — multi_person", "Default — sponsor", etc. in
// the slides rail and can build into them. Custom layouts they create
// with + New are unaffected by Restore-to-factory.
// ============================================================================

// Layout 11 chrome — extracted directly from kronos_theme.pptx (A2.5 seed).
// Header image (#growbeyond + BNI KRONOS): (0.246, 0.273, 12.841, 0.944)"
// Footer image (red curve + hashtags): (0, 6.413, 13.333, 1.087)"
// Background: theme_background.jpeg (radiating lines, full-bleed).

const SEED_ASSET_BG = "_seed/kronos-bg";
const SEED_ASSET_HEADER = "_seed/kronos-header";
const SEED_ASSET_FOOTER = "_seed/kronos-footer";

const CHROME_HEADER_BBOX = { x: 0.246, y: 0.273, w: 12.841, h: 0.944 };
const CHROME_FOOTER_BBOX = { x: 0, y: 6.413, w: 13.333, h: 1.087 };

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

// ── Public factory ──────────────────────────────────────────────────────────

/**
 * Returns a blank MasterLayoutDocument for the given templateKey: the
 * kronos chrome (header / footer / background) and zero slots. Admins
 * build the layout themselves in the /layouts editor — placing text
 * boxes / photo regions / images and naming them via the canonical
 * Field-name picker (TEMPLATE_FIELDS).
 *
 * The schema's per-templateKey `required` slots are NOT enforced here —
 * compatibility checking happens at READ time (`isLayoutCompatible`)
 * for the slide-manager dropdown filter, not at factory time.
 */
export function defaultLayoutDocument(templateKey: TemplateKey): MasterLayoutDocument {
  return {
    version: 1,
    templateKey,
    size: { w: SLIDE_W_INCHES, h: SLIDE_H_INCHES, unit: "in" },
    background: { type: "image", assetId: SEED_ASSET_BG, fit: "cover" },
    elements: chromeElements(),
    slots: [],
  };
}

/** Default human-friendly name for a per-template default layout. */
export function defaultLayoutName(templateKey: TemplateKey): string {
  // Keep this stable — bootstrap uses it as the unique name per
  // (chapter, templateKey). Renaming after seeding would orphan the relation.
  return `Default — ${templateKey}`;
}
