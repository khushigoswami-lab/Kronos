import { z } from "zod";
import { prisma } from "@/lib/prisma";

export type CentralStatItem = {
  value: string;
  label: string;
  icon?: string;
};

export const CANONICAL_GLOBAL_TITLE = "Global Stats — Last 12 Months";
export const CANONICAL_GLOBAL_STATS: readonly CentralStatItem[] = [
  { value: "11,718", label: "Chapters", icon: "chapters" },
  { value: "76", label: "Countries", icon: "countries" },
  { value: "3,56,436", label: "Members", icon: "members" },
  { value: "17.7 Million", label: "Referrals", icon: "referrals_gray" },
  { value: "27 Billion", label: "Business", icon: "business_gray" },
] as const;

export const CANONICAL_INDIA_TITLE = "India Stats — Last 12 Months";
export const CANONICAL_INDIA_STATS: readonly CentralStatItem[] = [
  { value: "1,487", label: "Chapters", icon: "chapters" },
  { value: "142", label: "Cities", icon: "cities" },
  { value: "72,364", label: "Indian Members", icon: "members" },
  { value: "3,83,305", label: "Referrals", icon: "referrals" },
  { value: "₹5,371 cr.", label: "Business", icon: "business" },
] as const;

export const centralStatItemSchema = z.object({
  value: z.string().min(1, "Value is required"),
  label: z.string().min(1, "Label is required"),
  icon: z.string().optional(),
});

export const updateCentralStatsSchema = z.object({
  globalStats: z.array(centralStatItemSchema).min(1, "At least one global stat is required").optional(),
  indiaStats: z.array(centralStatItemSchema).min(1, "At least one India stat is required").optional(),
});

export type UpdateCentralStatsInput = z.infer<typeof updateCentralStatsSchema>;

export type PlatformCentralStats = {
  globalStats: CentralStatItem[];
  indiaStats: CentralStatItem[];
};

function parseStatList(raw: unknown, fallback: readonly CentralStatItem[]): CentralStatItem[] {
  if (!raw) return [...fallback];
  if (Array.isArray(raw)) {
    const valid = raw.filter(
      (item): item is CentralStatItem =>
        typeof item === "object" &&
        item !== null &&
        typeof (item as Record<string, unknown>).value === "string" &&
        typeof (item as Record<string, unknown>).label === "string"
    );
    if (valid.length > 0) return valid;
  }
  return [...fallback];
}

/**
 * Loads platform-wide central stats from the PlatformSettings singleton.
 * Falls back to canonical values when unset or invalid.
 */
export async function getPlatformCentralStats(): Promise<PlatformCentralStats> {
  try {
    if (!prisma?.platformSettings?.findUnique) {
      return {
        globalStats: [...CANONICAL_GLOBAL_STATS],
        indiaStats: [...CANONICAL_INDIA_STATS],
      };
    }
    const settings = await prisma.platformSettings.findUnique({
      where: { id: "singleton" },
      select: { centralGlobalStats: true, centralIndiaStats: true },
    });

    return {
      globalStats: parseStatList(settings?.centralGlobalStats, CANONICAL_GLOBAL_STATS),
      indiaStats: parseStatList(settings?.centralIndiaStats, CANONICAL_INDIA_STATS),
    };
  } catch (error) {
    console.error("[central-stats] Failed to load PlatformSettings central stats, using canonical defaults:", error);
    return {
      globalStats: [...CANONICAL_GLOBAL_STATS],
      indiaStats: [...CANONICAL_INDIA_STATS],
    };
  }
}

/**
 * Resolves effective slide configuration for slide_28_global_stats and slide_29_india_stats.
 * If hasOverride is true and valid custom stats exist, the chapter override wins.
 * Otherwise, falls back to the central platform stats.
 */
export function resolveEffectiveStatsSlideConfig(
  slideKey: string,
  chapterConfig: Record<string, unknown> | null | undefined,
  centralStats: PlatformCentralStats
): Record<string, unknown> {
  const baseKey = slideKey.replace(/__\d+$/, "");
  if (baseKey !== "slide_28_global_stats" && baseKey !== "slide_29_india_stats") {
    return chapterConfig ?? {};
  }

  const isGlobal = baseKey === "slide_28_global_stats";
  const defaultTitle = isGlobal ? CANONICAL_GLOBAL_TITLE : CANONICAL_INDIA_TITLE;
  const centralItems = isGlobal ? centralStats.globalStats : centralStats.indiaStats;

  const hasOverride = chapterConfig?.hasOverride === true;
  const customStats = Array.isArray(chapterConfig?.stats) ? chapterConfig?.stats : null;

  if (hasOverride && customStats && customStats.length > 0) {
    return {
      ...(chapterConfig ?? {}),
      hasOverride: true,
      title: chapterConfig?.title || defaultTitle,
      stats: customStats,
    };
  }

  return {
    ...(chapterConfig ?? {}),
    hasOverride: false,
    title: chapterConfig?.title || defaultTitle,
    stats: centralItems,
  };
}
