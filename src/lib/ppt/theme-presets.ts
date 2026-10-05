/**
 * Shared write path for the chapter theme. `ChapterTheme` stays the materialised active theme;
 * `ChapterThemePreset.brand` holds named snapshots of it. Everything that writes the row
 * (PUT /theme, preset activation, PATCH of the active preset) goes through the helpers here so
 * the asset-ownership check and the public-logo promotion exist exactly once.
 */
import type { Prisma } from "@prisma/client";
import { classifyPublicChapterBrandingAssets } from "./public-layout-classifier";
import {
  chapterThemeBodySchema,
  type ChapterThemeBrand,
  type ChapterThemeLogoEntry,
} from "./chapter-theme-schema";
import { defaultThemeSettings, parseThemeSettings } from "./chapter-theme-settings";
import type { ThemePresetDetail, ThemePresetSummary } from "./theme-presets-types";

type ThemeTx = Prisma.TransactionClient;

/** A referenced asset is not a LayoutAsset of this chapter (maps to 404, non-disclosing). */
export class ThemeAssetNotFoundError extends Error {}
/** `settings.layoutOverrides` targets a master that is not a live master of this chapter (maps to 400). */
export class ThemeLayoutOverrideError extends Error {}

const BRAND_SHAPE_KEYS = Object.keys(chapterThemeBodySchema.shape);
/** Columns copied between the row and a brand: every key of the PUT /theme body except `settings`. */
const BRAND_KEYS = BRAND_SHAPE_KEYS.filter((key) => key !== "settings");

/** Column defaults of the boolean (non-nullable) ChapterTheme fields, applied when a brand does not say. */
const BOOLEAN_DEFAULTS: Record<string, boolean> = {
  headerEnabled: true,
  footerEnabled: true,
  bgEnabled: false,
  gradientEnabled: false,
  chapterNameEnabled: false,
  accentLineEnabled: false,
  timerEnabled: false,
  headerTextBold: false,
  headerTextItalic: false,
  footerTextBold: false,
  footerTextItalic: false,
};

export function stringAssetId(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value : null;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function autoMigrateLogos(theme: Record<string, any>): ChapterThemeLogoEntry[] {
  if (Array.isArray(theme.logos) && theme.logos.length > 0) {
    return theme.logos as ChapterThemeLogoEntry[];
  }
  const migrated: ChapterThemeLogoEntry[] = [];
  if (theme.logoAssetId) {
    migrated.push({
      assetId: theme.logoAssetId,
      xIn: theme.logoXIn ?? 0.5,
      yIn: theme.logoYIn ?? 6.0,
      widthIn: theme.logoWidthIn ?? 1.5,
      opacity: theme.logoOpacity ?? null,
    });
  }
  if (theme.logo2AssetId) {
    migrated.push({
      assetId: theme.logo2AssetId,
      xIn: theme.logo2XIn ?? 2.5,
      yIn: theme.logo2YIn ?? 6.0,
      widthIn: theme.logo2WidthIn ?? 1.5,
      opacity: theme.logo2Opacity ?? null,
    });
  }
  return migrated;
}

function assetIdsForTheme(theme: Record<string, unknown>): string[] {
  const ids = new Set<string>();
  for (const field of ["logoAssetId", "logo2AssetId", "headerAssetId", "footerAssetId", "bgAssetId"]) {
    const id = stringAssetId(theme[field]);
    if (id) ids.add(id);
  }
  for (const logo of autoMigrateLogos(theme)) {
    ids.add(logo.assetId);
  }
  return [...ids];
}

function isSeedAssetId(id: string): boolean {
  return id.startsWith("_seed/");
}

/**
 * Chapter-owned asset ids referenced from the incoming `settings`. Seed ids
 * (`_seed/...`) are bundled assets resolved at generation time, not LayoutAsset rows.
 */
function assetIdsForSettings(settings: ChapterThemeBrand["settings"]): string[] {
  if (!settings) return [];
  const ids = new Set<string>();
  const iconAssetId = settings.pageNumber?.iconAssetId;
  if (iconAssetId && !isSeedAssetId(iconAssetId)) ids.add(iconAssetId);
  for (const id of settings.replaceBackgroundAssetIds) {
    if (!isSeedAssetId(id)) ids.add(id);
  }
  return [...ids];
}

/**
 * Keeps the legacy scalar logo columns and `logos[]` consistent for a partial body (PUT /theme)
 * or, with `current = null`, for a whole brand being materialised.
 */
export function legacyLogoSync(
  parsed: Pick<ChapterThemeBrand, "logoAssetId" | "logoXIn" | "logoYIn" | "logoWidthIn" | "logoOpacity" | "logos">,
  current: Record<string, unknown> | null,
): Record<string, unknown> {
  // An explicitly supplied scalar primary wins over logos[0]. If the scalar
  // is omitted, retain the old editor behaviour where a non-empty logos[]
  // updates the legacy scalar fields from its first entry.
  if (parsed.logoAssetId !== undefined && parsed.logoAssetId !== null) {
    if (parsed.logos !== undefined) {
      return {
        logoAssetId: parsed.logoAssetId,
        logoXIn: parsed.logoXIn ?? current?.logoXIn ?? 0.5,
        logoYIn: parsed.logoYIn ?? current?.logoYIn ?? 6.0,
        logoWidthIn: parsed.logoWidthIn ?? current?.logoWidthIn ?? 1.5,
        logoOpacity: parsed.logoOpacity ?? current?.logoOpacity ?? null,
      };
    }
    return {
      logos: [{
        assetId: parsed.logoAssetId,
        xIn: parsed.logoXIn ?? 0.5,
        yIn: parsed.logoYIn ?? 6.0,
        widthIn: parsed.logoWidthIn ?? 1.5,
        opacity: parsed.logoOpacity ?? null,
      }],
    };
  }

  if (parsed.logos && parsed.logos.length > 0) {
    const logo = parsed.logos[0];
    return {
      logoAssetId: logo.assetId,
      logoXIn: logo.xIn,
      logoYIn: logo.yIn,
      logoWidthIn: logo.widthIn,
      logoOpacity: logo.opacity,
    };
  }

  if (parsed.logoAssetId === null && parsed.logos !== undefined) {
    return {
      logoAssetId: null,
      logoXIn: null,
      logoYIn: null,
      logoWidthIn: null,
      logoOpacity: null,
      logos: [],
    };
  }

  return {};
}

function publicLogoAssetId(
  chapterId: string,
  theme: Record<string, unknown>,
  assets: Array<{
    id: string;
    chapterId: string;
    filename: string;
    sha256: string;
    publishingScope: "PRIVATE_PPT" | "PUBLIC_CHAPTER_BRANDING" | "PUBLIC_APPROVED_MEDIA";
  }>,
): string | null {
  const classified = classifyPublicChapterBrandingAssets([
    {
      chapterId,
      logoAssetId: stringAssetId(theme.logoAssetId),
      logos: theme.logos,
    },
  ], assets);
  if (classified.unresolved.length > 0) throw new ThemeAssetNotFoundError();
  return classified.references[0]?.assetId ?? null;
}

/**
 * Verifies every asset the (prospective) theme references is a LayoutAsset of `chapterId` and
 * returns the logo asset that must be promoted to PUBLIC_CHAPTER_BRANDING (or null).
 */
export async function assertThemeAssetsOwned(
  tx: ThemeTx,
  chapterId: string,
  prospective: Record<string, unknown>,
  settings: ChapterThemeBrand["settings"],
): Promise<string | null> {
  const assetIds = [...new Set([...assetIdsForTheme(prospective), ...assetIdsForSettings(settings)])];
  const assets = assetIds.length === 0
    ? []
    : await tx.layoutAsset.findMany({
        where: { chapterId, id: { in: assetIds } },
        select: { id: true, chapterId: true, filename: true, sha256: true, publishingScope: true },
      });
  if (assets.length !== assetIds.length) throw new ThemeAssetNotFoundError();
  return publicLogoAssetId(chapterId, prospective, assets);
}

/** `settings.layoutOverrides` values must be non-archived masters of this chapter. */
export async function assertLayoutOverrideTargets(
  tx: ThemeTx,
  chapterId: string,
  settings: ChapterThemeBrand["settings"],
): Promise<void> {
  const targets = [...new Set(Object.values(settings?.layoutOverrides ?? {}))];
  if (targets.length === 0) return;
  const masters = await tx.masterLayout.findMany({
    where: { chapterId, id: { in: targets }, isArchived: false },
    select: { id: true },
  });
  if (masters.length !== targets.length) throw new ThemeLayoutOverrideError();
}

export async function promotePublicLogo(tx: ThemeTx, chapterId: string, publicAssetId: string | null): Promise<void> {
  if (!publicAssetId) return;
  await tx.layoutAsset.updateMany({
    where: { id: publicAssetId, chapterId, publishingScope: "PRIVATE_PPT" },
    data: { publishingScope: "PUBLIC_CHAPTER_BRANDING" },
  });
}

/**
 * Drops the top-level keys that fail validation (a legacy row may hold a value the body schema
 * does not accept) so a snapshot never carries an invalid field. Never throws.
 */
function sanitizeBrand(raw: unknown): ChapterThemeBrand {
  const first = chapterThemeBodySchema.safeParse(raw);
  if (first.success) return first.data;
  const bad = new Set(first.error.issues.map((issue) => String(issue.path[0])));
  console.warn(`[chapter-theme] dropping invalid brand fields: ${[...bad].join(", ")}`);
  const source = typeof raw === "object" && raw !== null ? (raw as Record<string, unknown>) : {};
  const salvaged = Object.fromEntries(Object.entries(source).filter(([key]) => !bad.has(key)));
  const second = chapterThemeBodySchema.safeParse(salvaged);
  return second.success ? second.data : {};
}

/** Tolerant read of a stored `ChapterThemePreset.brand`. */
export function parseStoredBrand(raw: unknown): ChapterThemeBrand {
  return sanitizeBrand(raw ?? {});
}

/** Snapshot of a ChapterTheme row as a brand (the PUT /theme field whitelist plus normalised `settings`). */
export function themeRowToBrand(row: Record<string, unknown>): ChapterThemeBrand {
  const brand: Record<string, unknown> = {};
  for (const key of BRAND_KEYS) {
    if (key === "logos") continue;
    const value = row[key];
    if (value !== undefined) brand[key] = value;
  }
  brand.logos = autoMigrateLogos(row);
  brand.settings = parseThemeSettings(row.settings);
  return sanitizeBrand(brand);
}

/**
 * The full ChapterTheme column data for a brand. A brand is a complete snapshot, so a field it
 * does not mention is reset (null / the column default) rather than kept from the previous theme.
 * `settings` falls back to the LEGACY defaults for the same reason.
 */
export function brandToThemeData(brand: ChapterThemeBrand): Record<string, unknown> {
  const { settings, ...rest } = brand;
  const source = rest as Record<string, unknown>;
  const data: Record<string, unknown> = {};
  for (const key of BRAND_KEYS) {
    if (key in BOOLEAN_DEFAULTS) data[key] = source[key] ?? BOOLEAN_DEFAULTS[key];
    else data[key] = source[key] ?? null;
  }
  data.logos = rest.logos ?? [];
  Object.assign(data, legacyLogoSync(rest, null));
  data.settings = settings ?? defaultThemeSettings();
  return data;
}

/** Brand of a freshly created preset when neither a source preset nor a ChapterTheme row exists. */
export function defaultBrand(): ChapterThemeBrand {
  return { settings: defaultThemeSettings() };
}

/**
 * Materialises `brand` as the chapter's active theme row (full replace), with the same
 * asset-ownership check and logo promotion as PUT /theme.
 */
export async function writeActiveTheme(
  tx: ThemeTx,
  chapterId: string,
  brand: ChapterThemeBrand,
  userId: string,
) {
  const data = brandToThemeData(brand);
  const publicAssetId = await assertThemeAssetsOwned(tx, chapterId, data, brand.settings ?? null);
  const row = { ...data, updatedBy: userId } as Prisma.ChapterThemeUncheckedUpdateInput;
  const saved = await tx.chapterTheme.upsert({
    where: { chapterId },
    create: { chapterId, ...data, updatedBy: userId } as Prisma.ChapterThemeUncheckedCreateInput,
    update: row,
  });
  await promotePublicLogo(tx, chapterId, publicAssetId);
  return saved;
}

/** Write-through: keep the active preset's brand equal to the row that was just saved. */
export async function syncActivePresetBrand(
  tx: ThemeTx,
  chapterId: string,
  savedRow: Record<string, unknown>,
  userId: string,
): Promise<void> {
  const active = await tx.chapterThemePreset.findFirst({ where: { chapterId, isActive: true }, select: { id: true } });
  if (!active) return;
  await tx.chapterThemePreset.update({
    where: { id: active.id },
    data: { brand: themeRowToBrand(savedRow) as Prisma.InputJsonValue, updatedBy: userId },
  });
}

interface PresetRowLike {
  id: string;
  name: string;
  isActive: boolean;
  updatedAt: Date;
  brand?: unknown;
}

export function toPresetSummary(row: PresetRowLike): ThemePresetSummary {
  return { id: row.id, name: row.name, isActive: row.isActive, updatedAt: row.updatedAt.toISOString() };
}

export function toPresetDetail(row: PresetRowLike): ThemePresetDetail {
  return { ...toPresetSummary(row), brand: parseStoredBrand(row.brand) };
}
