/**
 * Effective chapter theme for one generation, and its `chapter_theme` payload for the ppt-service.
 *
 * "Effective" = the preset asked for by id (rendered in memory, no DB write), else the chapter's
 * materialised ChapterTheme row (the active theme), else nothing. The payload is always sent;
 * for LEGACY it is only `{ id, name, chromeMode }` so nothing else about the request changes.
 */
import type { Prisma, PrismaClient } from "@prisma/client";
import type { ChapterThemePayload, ChapterThemePayloadTimerShape } from "./chapter-theme-payload-types";
import { normalizeLogos, type ChapterThemeBrandFields } from "./chapter-theme-elements";
import {
  defaultThemeSettings,
  parseThemeSettings,
  type ChapterThemeSettings,
} from "./chapter-theme-settings";
import { buildLayoutAssetLookup } from "./layout-asset-lookup";
import { brandToThemeData, parseStoredBrand } from "./theme-presets";

const DEFAULT_HEADER_HEIGHT_IN = 0.6;
const DEFAULT_FOOTER_HEIGHT_IN = 0.4;
const NO_THEME_ID = "none";
const ROW_THEME_ID = "chapter-theme";

/** A preset id that is unknown, or belongs to another chapter (routes map this to 404). */
export class ChapterThemePresetNotFoundError extends Error {
  constructor() {
    super("Theme preset not found");
    this.name = "ChapterThemePresetNotFoundError";
  }
}

/** The ChapterTheme columns beyond {@link ChapterThemeBrandFields} that the payload needs. */
export interface ChapterThemePaletteFields {
  colorAccent: string | null;
  colorText: string | null;
  colorBackground: string | null;
}

/** A ChapterTheme-row-shaped theme with its `settings` parsed. */
export type EffectiveThemeRow = ChapterThemeBrandFields &
  ChapterThemePaletteFields & { settings: ChapterThemeSettings };

export interface EffectiveChapterTheme {
  source: "preset" | "row" | "none";
  /** The preset used (requested, or the chapter's active one for the row); null when there is none. */
  presetId: string | null;
  name: string;
  theme: EffectiveThemeRow | null;
}

/** The delegates this module reads. Optional so partial test doubles (and a missing table) degrade to "no theme". */
export interface ThemeReaderDb {
  chapterTheme?: { findUnique: (args: { where: { chapterId: string } }) => Promise<unknown> };
  chapterThemePreset?: {
    findFirst: (args: { where: Record<string, unknown> }) => Promise<unknown>;
  };
}

type PresetRow = { id: string; name: string; brand: unknown };

export async function resolveEffectiveChapterTheme(
  db: ThemeReaderDb | Pick<PrismaClient, "chapterTheme" | "chapterThemePreset"> | Prisma.TransactionClient,
  chapterId: string,
  themePresetId?: string | null,
): Promise<EffectiveChapterTheme> {
  const reader = db as ThemeReaderDb;

  if (themePresetId) {
    const preset = (await reader.chapterThemePreset?.findFirst({
      where: { id: themePresetId, chapterId },
    })) as PresetRow | null | undefined;
    if (!preset) throw new ChapterThemePresetNotFoundError();
    const data = brandToThemeData(parseStoredBrand(preset.brand));
    return {
      source: "preset",
      presetId: preset.id,
      name: preset.name,
      theme: { ...data, settings: parseThemeSettings(data.settings) } as unknown as EffectiveThemeRow,
    };
  }

  const row = (await reader.chapterTheme?.findUnique({ where: { chapterId } })) as
    | (Record<string, unknown> & { settings?: unknown })
    | null
    | undefined;
  if (!row) return { source: "none", presetId: null, name: "No theme", theme: null };

  // The row is the active theme; the active preset only supplies its name and id.
  const active = (await reader.chapterThemePreset?.findFirst({
    where: { chapterId, isActive: true },
  })) as PresetRow | null | undefined;
  return {
    source: "row",
    presetId: active?.id ?? null,
    name: active?.name ?? "Chapter theme",
    theme: { ...row, settings: parseThemeSettings(row.settings) } as unknown as EffectiveThemeRow,
  };
}

function timerShape(value: string | null | undefined): ChapterThemePayloadTimerShape | null {
  if (value === "rect" || value === "rounded" || value === "circle" || value === "snip-top-left") return value;
  if (value === "rectangle") return "rect";
  return null;
}

export function buildChapterThemePayload(effective: EffectiveChapterTheme): ChapterThemePayload {
  const theme = effective.theme;
  const settings = theme?.settings ?? defaultThemeSettings();
  const id = effective.presetId ?? (effective.source === "none" ? NO_THEME_ID : ROW_THEME_ID);
  const payload: ChapterThemePayload = { id, name: effective.name, chromeMode: settings.chromeMode };
  if (settings.chromeMode !== "BASE_LAYOUT" || !theme) return payload;

  payload.background =
    theme.bgEnabled && theme.bgAssetId
      ? { assetId: theme.bgAssetId, fit: theme.bgFit === "cover" ? "cover" : "stretch" }
      : null;
  payload.header =
    theme.headerEnabled && theme.headerAssetId
      ? {
          assetId: theme.headerAssetId,
          heightIn: theme.headerHeightIn ?? DEFAULT_HEADER_HEIGHT_IN,
          opacity: theme.headerOpacity ?? 1,
        }
      : null;
  payload.footer =
    theme.footerEnabled && theme.footerAssetId
      ? {
          assetId: theme.footerAssetId,
          heightIn: theme.footerHeightIn ?? DEFAULT_FOOTER_HEIGHT_IN,
          opacity: theme.footerOpacity ?? 1,
        }
      : null;
  payload.logos = normalizeLogos(theme).map((logo) => ({
    assetId: logo.assetId,
    xIn: logo.xIn,
    yIn: logo.yIn,
    widthIn: logo.widthIn,
    opacity: logo.opacity ?? 1,
  }));
  payload.palette = {
    primary: theme.colorPrimary ?? null,
    text: theme.colorText ?? null,
    muted: theme.colorSecondary ?? null,
    accent: theme.colorAccent ?? null,
    background: theme.colorBackground ?? null,
  };
  payload.fontFamily = settings.fontFamily;
  payload.photoShape = settings.photoShape ?? null;
  payload.keepOutZones = (settings.keepOutZones ?? []).map((zone) => ({
    xIn: zone.xIn,
    yIn: zone.yIn,
    widthIn: zone.widthIn,
    heightIn: zone.heightIn,
  }));

  const pageNumber = settings.pageNumber;
  payload.pageNumber =
    pageNumber?.enabled
      ? {
          xIn: pageNumber.xIn,
          yIn: pageNumber.yIn,
          widthIn: pageNumber.widthIn,
          heightIn: pageNumber.heightIn,
          fontSizePt: pageNumber.fontSizePt,
          color: pageNumber.color,
          bold: pageNumber.bold,
          align: pageNumber.align,
          minDigits: pageNumber.minDigits,
          icon:
            pageNumber.iconAssetId &&
            pageNumber.iconXIn !== null &&
            pageNumber.iconYIn !== null &&
            pageNumber.iconWidthIn !== null &&
            pageNumber.iconHeightIn !== null
              ? {
                  assetId: pageNumber.iconAssetId,
                  xIn: pageNumber.iconXIn,
                  yIn: pageNumber.iconYIn,
                  widthIn: pageNumber.iconWidthIn,
                  heightIn: pageNumber.iconHeightIn,
                }
              : null,
        }
      : null;

  const timer = {
    bgColor: theme.timerBgColor ?? null,
    textColor: theme.timerTextColor ?? null,
    shape: timerShape(theme.timerShape),
    fontFamily: theme.timerFontFamily ?? null,
  };
  payload.timer = Object.values(timer).some((value) => value !== null) ? timer : null;
  return payload;
}

/** Every asset id the payload references (BASE_LAYOUT only; LEGACY references none). */
export function chapterThemeAssetIds(payload: ChapterThemePayload): string[] {
  const ids = new Set<string>();
  if (payload.background) ids.add(payload.background.assetId);
  if (payload.header) ids.add(payload.header.assetId);
  if (payload.footer) ids.add(payload.footer.assetId);
  for (const logo of payload.logos ?? []) ids.add(logo.assetId);
  if (payload.pageNumber?.icon) ids.add(payload.pageNumber.icon.assetId);
  return [...ids];
}

/**
 * Returns a new request body carrying `chapter_theme`. For BASE_LAYOUT the theme's own assets are
 * added to `asset_lookup` (an id already present keeps its entry). LEGACY changes nothing else.
 */
export function attachChapterThemeToPayload(
  body: Record<string, unknown>,
  payload: ChapterThemePayload,
  assetRows: Array<{ id: string; chapterId: string; filename: string }>,
): Record<string, unknown> {
  const out: Record<string, unknown> = { ...body, chapter_theme: payload };
  if (payload.chromeMode !== "BASE_LAYOUT") return out;

  const ids = new Set(chapterThemeAssetIds(payload));
  const lookup = buildLayoutAssetLookup(assetRows.filter((asset) => ids.has(asset.id)));
  const existing =
    body.asset_lookup && typeof body.asset_lookup === "object" && !Array.isArray(body.asset_lookup)
      ? (body.asset_lookup as Record<string, string>)
      : {};
  out.asset_lookup = { ...lookup, ...existing };
  return out;
}
