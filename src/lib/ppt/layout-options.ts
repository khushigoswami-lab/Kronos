import { z } from "zod";
import type { MasterLayoutDocument } from "./master-layout";
import { masterLayoutDocumentSchema } from "./master-layout";

// ============================================================================
// layout-options — Per-chapter deck layout presets ("PPT Layout Options")
//
// The Login & Layout Selection spec defines a fixed set of selectable deck
// layout options per chapter. Each option (other than CUSTOM) maps to a
// built-in MasterLayoutDocument that is applied as the chapter-level chrome
// source at PPT generation time — i.e. slides WITHOUT a per-slide layout
// override render with the preset's background + decorative elements.
//
//   PPT_STANDARD      → no forced chrome (stock, blank theme look)
//   COMPLETE_DASHBOARD → dashboard-styled chrome (stat panel bands)
//   EXECUTIVE_VIEW    → dark executive chrome with gold accents
//   MEMBER_VIEW       → warm, photo-forward member chrome
//   CHAPTER_SUMMARY   → red-branded summary chrome
//   CUSTOM            → the chapter's own MasterLayout designs decide
//                       (existing behavior: active layout snapshot wins)
//
// Value strings intentionally mirror the Prisma enum PptLayoutOption
// (prisma/schema.prisma). Keeping the literal union local (no @prisma/client
// import) lets client components consume labels/swatches without bundling
// the Prisma client.
// ============================================================================

export const PPT_LAYOUT_OPTIONS = [
  "PPT_STANDARD",
  "TRAFFIC_LIGHT_FORMAT",
  "COMPLETE_DASHBOARD",
  "EXECUTIVE_VIEW",
  "MEMBER_VIEW",
  "CHAPTER_SUMMARY",
  "CUSTOM",
] as const;

export type PptLayoutOptionValue = (typeof PPT_LAYOUT_OPTIONS)[number];

export const pptLayoutOptionSchema = z.enum(PPT_LAYOUT_OPTIONS);

// ── Document factories ──────────────────────────────────────────────────────

type Bbox = { x: number; y: number; w: number; h: number };

const SLIDE_SIZE = { w: 13.333, h: 7.5, unit: "in" } as const;

const font = (color: string, size: number, weight: 400 | 500 | 600 | 700 = 400) => ({
  family: "Arial",
  size,
  weight,
  color,
});

function rect(
  id: string,
  bbox: Bbox,
  fill: string,
  opts?: { cornerRadius?: number; opacity?: number; stroke?: { color: string; width: number } },
) {
  return {
    id,
    type: "rect" as const,
    bbox,
    fill: { type: "solid" as const, color: fill },
    ...(opts?.cornerRadius !== undefined ? { cornerRadius: opts.cornerRadius } : {}),
    ...(opts?.opacity !== undefined ? { opacity: opts.opacity } : {}),
    ...(opts?.stroke ? { stroke: opts.stroke } : {}),
  };
}

function line(id: string, from: { x: number; y: number }, to: { x: number; y: number }, color: string, width: number) {
  return { id, type: "line" as const, from, to, stroke: { color, width } };
}

// Shared slot regions so the preset chrome stays compatible with the widest
// set of templateKeys (photo/name templates expect photo_grid + names;
// content templates expect title/subtitle/body). Slots are advisory regions
// for future dynamic content — render_chrome draws background + elements
// only (ppt-service/master_layout.py).
function commonSlots(opts?: { dark?: boolean }) {
  const titleColor = opts?.dark ? "#F8FAFC" : "#1E293B";
  const subtitleColor = opts?.dark ? "#CBD5E1" : "#475569";
  const namesColor = opts?.dark ? "#E2E8F0" : "#334155";
  return [
    {
      id: "slot_title",
      name: "title",
      kind: "title" as const,
      bbox: { x: 0.6, y: 0.42, w: 12.13, h: 0.66 },
      defaultFont: font(titleColor, 30, 700),
      align: "left" as const,
    },
    {
      id: "slot_subtitle",
      name: "subtitle",
      kind: "subtitle" as const,
      bbox: { x: 0.6, y: 1.12, w: 12.13, h: 0.5 },
      defaultFont: font(subtitleColor, 16, 500),
      align: "left" as const,
    },
    {
      id: "slot_body",
      name: "body",
      kind: "body" as const,
      bbox: { x: 0.6, y: 1.75, w: 12.13, h: 4.55 },
    },
    {
      id: "slot_photos",
      name: "photos",
      kind: "photo_grid" as const,
      bbox: { x: 0.6, y: 1.75, w: 12.13, h: 4.15 },
      photoShape: "rounded_rect" as const,
    },
    {
      id: "slot_names",
      name: "names",
      kind: "names" as const,
      bbox: { x: 0.6, y: 5.95, w: 12.13, h: 0.9 },
      defaultFont: font(namesColor, 14, 600),
      align: "center" as const,
    },
  ];
}

function baseDocument(background: string): MasterLayoutDocument {
  return {
    version: 1,
    size: SLIDE_SIZE,
    background: { type: "color", value: background },
    elements: [],
    slots: [],
    meta: { notes: "Built-in PPT layout option preset." },
  };
}

// Traffic Light Format — white canvas with green/amber/red header bands
// evoking the BNI traffic-light scoring system.
const TRAFFIC_LIGHT_FORMAT_DOCUMENT: MasterLayoutDocument = {
  ...baseDocument("#FFFFFF"),
  elements: [
    rect("green_band", { x: 0, y: 0, w: 4.44, h: 0.4 }, "#22C55E"),
    rect("amber_band", { x: 4.44, y: 0, w: 4.45, h: 0.4 }, "#F59E0B"),
    rect("red_band", { x: 8.89, y: 0, w: 4.44, h: 0.4 }, "#EF4444"),
    rect("footer_rule", { x: 0, y: 7.15, w: 13.333, h: 0.35 }, "#64748B"),
  ],
  slots: commonSlots(),
};

// Complete Dashboard — light slate canvas, navy header + footer bands with
// an amber accent rule; "stat panel" rects hint at dashboard chrome.
const COMPLETE_DASHBOARD_DOCUMENT: MasterLayoutDocument = {
  ...baseDocument("#F1F5F9"),
  elements: [
    rect("header_band", { x: 0, y: 0, w: 13.333, h: 0.85 }, "#0F172A"),
    rect("accent_rule", { x: 0, y: 0.85, w: 13.333, h: 0.07 }, "#F59E0B"),
    rect("panel_left", { x: 0.5, y: 5.6, w: 6.0, h: 1.35 }, "#FFFFFF", {
      cornerRadius: 0.12,
      stroke: { color: "#CBD5E1", width: 1 },
    }),
    rect("panel_right", { x: 6.83, y: 5.6, w: 6.0, h: 1.35 }, "#FFFFFF", {
      cornerRadius: 0.12,
      stroke: { color: "#CBD5E1", width: 1 },
    }),
    rect("footer_band", { x: 0, y: 7.05, w: 13.333, h: 0.45 }, "#0F172A"),
  ],
  slots: commonSlots(),
};

// Executive View — near-black canvas with a restrained gold crown band and
// a muted slate header; minimal, boardroom-grade chrome.
const EXECUTIVE_VIEW_DOCUMENT: MasterLayoutDocument = {
  ...baseDocument("#0B1220"),
  elements: [
    rect("header_band", { x: 0, y: 0, w: 13.333, h: 0.95 }, "#111C33"),
    rect("crown_band", { x: 0, y: 0.95, w: 13.333, h: 0.1 }, "#C9A227"),
    rect("base_rule", { x: 0, y: 7.08, w: 13.333, h: 0.42 }, "#111C33"),
    rect("crown_footer", { x: 0, y: 6.98, w: 13.333, h: 0.1 }, "#C9A227"),
  ],
  slots: commonSlots({ dark: true }),
};

// Member View — warm cream canvas with terracotta header and green accent;
// rounded photo frames put members front and center.
const MEMBER_VIEW_DOCUMENT: MasterLayoutDocument = {
  ...baseDocument("#FDF6E3"),
  elements: [
    rect("header_band", { x: 0, y: 0, w: 13.333, h: 0.8 }, "#9A3412"),
    rect("accent_rule", { x: 0, y: 0.8, w: 13.333, h: 0.08 }, "#15803D"),
    rect("photo_frame_1", { x: 0.7, y: 1.9, w: 5.85, h: 3.9 }, "#FFFBEB", {
      cornerRadius: 0.2,
      stroke: { color: "#D6C9A8", width: 1.5 },
    }),
    rect("photo_frame_2", { x: 6.78, y: 1.9, w: 5.85, h: 3.9 }, "#FFFBEB", {
      cornerRadius: 0.2,
      stroke: { color: "#D6C9A8", width: 1.5 },
    }),
    rect("footer_band", { x: 0, y: 7.05, w: 13.333, h: 0.45 }, "#9A3412"),
  ],
  slots: commonSlots(),
};

// Chapter Summary — white canvas with the BNI-red header/footer identity
// bands and a thin red left rule.
const CHAPTER_SUMMARY_DOCUMENT: MasterLayoutDocument = {
  ...baseDocument("#FFFFFF"),
  elements: [
    rect("header_band", { x: 0, y: 0, w: 13.333, h: 0.35 }, "#CF202E"),
    line("left_rule", { x: 0.35, y: 0.75 }, { x: 0.35, y: 6.95 }, "#CF202E", 2),
    rect("footer_band", { x: 0, y: 7.2, w: 13.333, h: 0.3 }, "#CF202E"),
  ],
  slots: commonSlots(),
};

// ── Public API ──────────────────────────────────────────────────────────────

export interface PptLayoutOptionMeta {
  value: PptLayoutOptionValue;
  label: string;
  description: string;
  /** null → no forced chrome; deck renders with the stock/blank theme. */
  document: MasterLayoutDocument | null;
  /** UI preview swatch only — never rendered into the deck. */
  swatch: { background: string; accent: string };
}

export const PPT_LAYOUT_OPTION_META: PptLayoutOptionMeta[] = [
  {
    value: "PPT_STANDARD",
    label: "PPT Standard",
    description: "Stock deck look with no extra chrome. Clean and unfussy.",
    document: null,
    swatch: { background: "#FFFFFF", accent: "#64748B" },
  },
  {
    value: "TRAFFIC_LIGHT_FORMAT",
    label: "Traffic Light Format",
    description: "Green/amber/red header bands reflecting BNI traffic-light scoring.",
    document: TRAFFIC_LIGHT_FORMAT_DOCUMENT,
    swatch: { background: "#FFFFFF", accent: "#22C55E" },
  },
  {
    value: "COMPLETE_DASHBOARD",
    label: "Complete Dashboard",
    description: "Dashboard-style chrome with stat panels and navy bands.",
    document: COMPLETE_DASHBOARD_DOCUMENT,
    swatch: { background: "#F1F5F9", accent: "#0F172A" },
  },
  {
    value: "EXECUTIVE_VIEW",
    label: "Executive View",
    description: "Dark, boardroom-grade chrome with gold accents.",
    document: EXECUTIVE_VIEW_DOCUMENT,
    swatch: { background: "#0B1220", accent: "#C9A227" },
  },
  {
    value: "MEMBER_VIEW",
    label: "Member View",
    description: "Warm, photo-forward chrome that puts members first.",
    document: MEMBER_VIEW_DOCUMENT,
    swatch: { background: "#FDF6E3", accent: "#9A3412" },
  },
  {
    value: "CHAPTER_SUMMARY",
    label: "Chapter Summary",
    description: "BNI-red branded summary chrome with clean white canvas.",
    document: CHAPTER_SUMMARY_DOCUMENT,
    swatch: { background: "#FFFFFF", accent: "#CF202E" },
  },
  {
    value: "CUSTOM",
    label: "Custom Layout",
    description: "Use your own master layouts designed in the Layouts editor.",
    document: null,
    swatch: { background: "#E2E8F0", accent: "#6366F1" },
  },
];

export function getPptLayoutOptionMeta(value: PptLayoutOptionValue): PptLayoutOptionMeta {
  return PPT_LAYOUT_OPTION_META.find((m) => m.value === value) ?? PPT_LAYOUT_OPTION_META[6];
}

/** Preset document for a concrete option. PPT_STANDARD and CUSTOM have none. */
export function getPptLayoutPresetDocument(
  value: PptLayoutOptionValue,
): MasterLayoutDocument | null {
  return getPptLayoutOptionMeta(value).document;
}

/**
 * Chapter-level layout source for deck resolution, given the chapter's
 * selected option and its active layout snapshot.
 *
 *   CUSTOM → the chapter's own designs (active snapshot), or nothing.
 *   Any preset option → the preset document, overriding the snapshot.
 *
 * Callers feed the result into resolveEffectiveLayout's
 * `chapterActiveSnapshot` argument — the per-slide override cascade is
 * unchanged.
 */
export function resolveChapterLayoutSource(params: {
  option: PptLayoutOptionValue | null | undefined;
  activeSnapshot: MasterLayoutDocument | null | undefined;
}): MasterLayoutDocument | null {
  const option = params.option ?? "CUSTOM";
  if (option === "CUSTOM") return params.activeSnapshot ?? null;
  return getPptLayoutPresetDocument(option);
}

/** Every built-in preset document must validate against the shared schema. */
export function validatePresetDocuments(): { value: PptLayoutOptionValue; ok: boolean }[] {
  return PPT_LAYOUT_OPTION_META.filter((m) => m.document !== null).map((m) => ({
    value: m.value,
    ok: masterLayoutDocumentSchema.safeParse(m.document).success,
  }));
}
