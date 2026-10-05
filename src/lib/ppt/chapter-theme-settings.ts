/**
 * Structured settings stored in `ChapterTheme.settings` (and in every
 * `ChapterThemePreset.brand.settings`). Everything here is opt-in: the defaults
 * are the LEGACY configuration, which renders exactly as before.
 *
 * Phase 1 of the LT20 theme: chromeMode / fontFamily / pageNumber /
 * replaceBackgroundAssetIds / layoutOverrides only take effect when
 * `chromeMode === 'BASE_LAYOUT'`.
 */
import { z } from "zod";

export const CHROME_MODES = ["LEGACY", "BASE_LAYOUT"] as const;
export type ChromeMode = (typeof CHROME_MODES)[number];

export interface PageNumberSettings {
  enabled: boolean;
  xIn: number;
  yIn: number;
  widthIn: number;
  heightIn: number;
  fontSizePt: number;
  color: string;
  bold: boolean;
  align: "left" | "center" | "right";
  minDigits: 1 | 2 | 3;
  iconAssetId: string | null;
  iconXIn: number | null;
  iconYIn: number | null;
  iconWidthIn: number | null;
  iconHeightIn: number | null;
}

/**
 * `layoutOverrides` is resolved in ONE hop: a slide whose definition uses master
 * `from` is rendered from master `to`; the result is never looked up again, so a
 * chain (A -> B, B -> C) renders A from B. Self-maps (A -> A) are rejected.
 */
export interface KeepOutZone {
  xIn: number;
  yIn: number;
  widthIn: number;
  heightIn: number;
}

/** Person-photo shape forced by the theme; null lets each layout / builder decide. */
export type PhotoShape = "rect";

export interface ChapterThemeSettings {
  chromeMode: ChromeMode;
  fontFamily: string | null;
  pageNumber: PageNumberSettings | null;
  replaceBackgroundAssetIds: string[];
  layoutOverrides: Record<string, string>;
  /** BASE_LAYOUT only: 'rect' makes every person photo a plain rectangle. null = as each layout says. */
  photoShape: PhotoShape | null;
  /** BASE_LAYOUT only: areas (inches on the 13.333 x 7.5 slide) that slide text is kept clear of. */
  keepOutZones: KeepOutZone[];
}

/** Read-only view of {@link ChapterThemeSettings}, as exposed by the frozen default constant. */
export interface ReadonlyChapterThemeSettings {
  readonly chromeMode: ChromeMode;
  readonly fontFamily: string | null;
  readonly pageNumber: Readonly<PageNumberSettings> | null;
  readonly replaceBackgroundAssetIds: readonly string[];
  readonly layoutOverrides: Readonly<Record<string, string>>;
  readonly photoShape: PhotoShape | null;
  readonly keepOutZones: readonly Readonly<KeepOutZone>[];
}

/** The shared, deeply frozen LEGACY defaults. Use {@link defaultThemeSettings} when you need a mutable copy. */
export const DEFAULT_THEME_SETTINGS: ReadonlyChapterThemeSettings = Object.freeze({
  chromeMode: "LEGACY",
  fontFamily: null,
  pageNumber: null,
  replaceBackgroundAssetIds: Object.freeze([] as string[]),
  layoutOverrides: Object.freeze({} as Record<string, string>),
  photoShape: null,
  keepOutZones: Object.freeze([] as KeepOutZone[]),
});

/** A fresh, mutable copy of the LEGACY defaults (never shares containers with other callers). */
export function defaultThemeSettings(): ChapterThemeSettings {
  return {
    chromeMode: "LEGACY",
    fontFamily: null,
    pageNumber: null,
    replaceBackgroundAssetIds: [],
    layoutOverrides: {},
    photoShape: null,
    keepOutZones: [],
  };
}

const SLIDE_WIDTH_IN = 13.333;
const SLIDE_HEIGHT_IN = 7.5;
const MAX_LIST_ENTRIES = 50;
export const MAX_KEEP_OUT_ZONES = 10;

const hexColor = z.string().regex(/^#[0-9a-fA-F]{6}$/, "Expected a #RRGGBB colour");
const xIn = z.number().finite().min(0).max(SLIDE_WIDTH_IN);
const yIn = z.number().finite().min(0).max(SLIDE_HEIGHT_IN);
const widthIn = z.number().finite().min(0.01).max(SLIDE_WIDTH_IN);
const heightIn = z.number().finite().min(0.01).max(SLIDE_HEIGHT_IN);
// z.guid() accepts any 8-4-4-4-12 hex id; z.uuid() would also insist on RFC version/variant bits.
const layoutId = z.guid();

const EXTENT_EPSILON = 1e-6;

const pageNumberObjectSchema = z
  .object({
    enabled: z.boolean().default(true),
    xIn,
    yIn,
    widthIn,
    heightIn,
    fontSizePt: z.number().finite().min(6).max(96),
    color: hexColor,
    bold: z.boolean().default(false),
    align: z.enum(["left", "center", "right"]).default("right"),
    minDigits: z.union([z.literal(1), z.literal(2), z.literal(3)]).default(1),
    iconAssetId: z.string().min(1).max(200).nullable().default(null),
    iconXIn: xIn.nullable().default(null),
    iconYIn: yIn.nullable().default(null),
    iconWidthIn: widthIn.nullable().default(null),
    iconHeightIn: heightIn.nullable().default(null),
  })
  .strict();

const pageNumberSchema = pageNumberObjectSchema
  .refine((p) => p.xIn + p.widthIn <= SLIDE_WIDTH_IN + EXTENT_EPSILON, {
    message: "Page number extends past the right edge of the slide",
    path: ["widthIn"],
  })
  .refine((p) => p.yIn + p.heightIn <= SLIDE_HEIGHT_IN + EXTENT_EPSILON, {
    message: "Page number extends past the bottom edge of the slide",
    path: ["heightIn"],
  })
  .refine(
    (p) =>
      p.iconAssetId === null ||
      (p.iconXIn !== null && p.iconYIn !== null && p.iconWidthIn !== null && p.iconHeightIn !== null),
    { message: "iconXIn, iconYIn, iconWidthIn and iconHeightIn are required when iconAssetId is set", path: ["iconAssetId"] },
  )
  .refine((p) => p.iconXIn === null || p.iconWidthIn === null || p.iconXIn + p.iconWidthIn <= SLIDE_WIDTH_IN + EXTENT_EPSILON, {
    message: "Icon extends past the right edge of the slide",
    path: ["iconWidthIn"],
  })
  .refine((p) => p.iconYIn === null || p.iconHeightIn === null || p.iconYIn + p.iconHeightIn <= SLIDE_HEIGHT_IN + EXTENT_EPSILON, {
    message: "Icon extends past the bottom edge of the slide",
    path: ["iconHeightIn"],
  });

const keepOutZoneSchema = z
  .object({ xIn, yIn, widthIn, heightIn })
  .strict()
  .refine((z) => z.xIn + z.widthIn <= SLIDE_WIDTH_IN + EXTENT_EPSILON, {
    message: "Keep-out area extends past the right edge of the slide",
    path: ["widthIn"],
  })
  .refine((z) => z.yIn + z.heightIn <= SLIDE_HEIGHT_IN + EXTENT_EPSILON, {
    message: "Keep-out area extends past the bottom edge of the slide",
    path: ["heightIn"],
  });

// Kept as a plain shape so parseThemeSettings can validate (and salvage) key by key.
const settingsShape = {
  chromeMode: z.enum(CHROME_MODES).default("LEGACY"),
  fontFamily: z.string().min(1).max(64).nullable().default(null),
  pageNumber: pageNumberSchema.nullable().default(null),
  replaceBackgroundAssetIds: z
    .array(z.string().min(1).max(200))
    .max(MAX_LIST_ENTRIES)
    .default(() => []),
  layoutOverrides: z
    .record(layoutId, layoutId)
    .refine((value) => Object.keys(value).length <= MAX_LIST_ENTRIES, {
      message: `At most ${MAX_LIST_ENTRIES} layout overrides`,
    })
    .refine((value) => Object.entries(value).every(([from, to]) => from.toLowerCase() !== to.toLowerCase()), {
      message: "A layout cannot be overridden with itself",
    })
    .default(() => ({})),
  photoShape: z.literal("rect").nullable().default(null),
  keepOutZones: z
    .array(keepOutZoneSchema)
    .max(MAX_KEEP_OUT_ZONES)
    .default(() => []),
};

/** Strict (unknown keys rejected); partial input allowed, defaults are filled. */
export const chapterThemeSettingsSchema = z.object(settingsShape).strict();

/**
 * Tolerant read of a stored `settings` value: valid keys are kept, invalid or
 * unknown input falls back to the defaults and logs one warning. Never throws.
 */
export function parseThemeSettings(raw: unknown): ChapterThemeSettings {
  if (raw === null || raw === undefined) return chapterThemeSettingsSchema.parse({});

  const whole = chapterThemeSettingsSchema.safeParse(raw);
  if (whole.success) return whole.data;

  if (typeof raw !== "object" || Array.isArray(raw)) {
    console.warn("[chapter-theme] ignoring invalid settings: expected an object");
    return chapterThemeSettingsSchema.parse({});
  }

  const stored = raw as Record<string, unknown>;
  const salvaged: Record<string, unknown> = {};
  const rejected: string[] = [];
  for (const key of Object.keys(settingsShape) as Array<keyof typeof settingsShape>) {
    if (!(key in stored)) continue;
    if (settingsShape[key].safeParse(stored[key]).success) salvaged[key] = stored[key];
    else rejected.push(key);
  }
  const unknown = Object.keys(stored).filter((key) => !(key in settingsShape));
  console.warn(
    `[chapter-theme] settings partly invalid; using defaults for: ${[...rejected, ...unknown].join(", ") || "(none)"}`,
  );
  return chapterThemeSettingsSchema.parse(salvaged);
}

/**
 * The parsed settings when `raw` selects BASE_LAYOUT chrome, else null. Every BASE_LAYOUT-only
 * behaviour is gated on this, so LEGACY (including a missing / null / malformed `settings`) is
 * guaranteed to take none of the new code paths.
 */
export function baseLayoutSettings(raw: unknown): ChapterThemeSettings | null {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return null;
  if ((raw as { chromeMode?: unknown }).chromeMode !== "BASE_LAYOUT") return null;
  return parseThemeSettings(raw);
}
