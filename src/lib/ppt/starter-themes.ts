import type { MasterLayoutDocument } from "./master-layout";

// ============================================================================
// starter-themes — Opt-in starter theme gallery (MR-D)
//
// A NEW, separate mechanism from `layout-defaults.ts`'s
// `defaultLayoutDocument()`. That function returns a truly blank canvas and
// is intentionally never extended to pre-seed chrome — see its own comment
// for why (two earlier starter-theme attempts, MR !103/!110/!115, fought us
// and were reverted). This module instead offers a small, fixed catalog of
// ready-made themes that a chapter admin can explicitly copy into their own
// MasterLayout via POST .../master-layout/from-starter-theme — never
// auto-created, only cloned on click ("Use this theme").
//
// Most entries are solid-color-only documents (no baked logo/decorative
// elements, since no chapter-specific LayoutAsset exists to reference yet).
// `kronos-classic` is the exception: an empty document with `background:
// { type: "theme" }` that relies on the baked kronos_theme.pptx layout 11
// for chrome — avoiding a double header/footer when cloned.
// ============================================================================

export interface StarterTheme {
  key: string;
  name: string;
  thumbnailUrl: string;
  document: MasterLayoutDocument;
}

const baseDoc = (background: MasterLayoutDocument["background"]): MasterLayoutDocument => ({
  version: 1,
  size: { w: 13.333, h: 7.5, unit: "in" },
  background,
  elements: [],
  slots: [],
});

// Solid-color-only documents for v1 — no baked logo/decorative elements,
// since no chapter-specific LayoutAsset exists to reference yet. A chapter
// customizes further, including their logo, after cloning.
// Kronos Classic is not solid-color-only: empty chrome + theme background,
// matching baked kronos_theme.pptx layout 11.
export const STARTER_THEMES: StarterTheme[] = [
  { key: "minimal-white", name: "Minimal White", thumbnailUrl: "/starter-themes/minimal-white.png", document: baseDoc({ type: "color", value: "#FFFFFF" }) },
  { key: "deep-navy", name: "Deep Navy", thumbnailUrl: "/starter-themes/deep-navy.png", document: baseDoc({ type: "color", value: "#0F172A" }) },
  { key: "corporate-blue", name: "Corporate Blue", thumbnailUrl: "/starter-themes/corporate-blue.png", document: baseDoc({ type: "color", value: "#1E3A8A" }) },
  { key: "warm-cream", name: "Warm Cream", thumbnailUrl: "/starter-themes/warm-cream.png", document: baseDoc({ type: "color", value: "#FDF6E3" }) },
  { key: "bni-red-accent", name: "BNI Red Accent", thumbnailUrl: "/starter-themes/bni-red-accent.png", document: baseDoc({ type: "color", value: "#CF202E" }) },
  {
    key: "kronos-classic",
    name: "Kronos Classic",
    thumbnailUrl: "/static/seed-assets/kronos-bg.jpeg",
    document: baseDoc({ type: "theme" }),
  },
];
