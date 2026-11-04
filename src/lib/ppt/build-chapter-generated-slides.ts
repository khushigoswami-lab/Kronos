import { prisma } from "@/lib/prisma";
import {
  buildDataDrivenSlides,
  buildDesignationSlides,
  buildRulesBasedSlides,
  type MemberForSlide,
  type SlideData,
} from "@/lib/ppt";
import { loadPublishedSeatingMembers } from "@/lib/ppt/seating-members";
import { SLIDE_SPEC_MAP } from "@/lib/ppt-slides";
import { isEmptyDesignationSlide } from "./generators/designation-core.mjs";
import {
  isStatsSlideKey,
  hasStatsCards,
  requireResolvedStats,
  resolveEffectiveStatsSlideConfig,
  type PlatformCentralStats,
} from "@/lib/central-stats";

const MEMBER_SELECT = {
  id: true,
  createdAt: true,
  firstName: true,
  lastName: true,
  company: true,
  category: true,
  bniTotalMonths: true,
  profile: {
    select: {
      memberPhotoUrl: true,
      photoCropX: true,
      photoCropY: true,
      photoCropZoom: true,
      companyLogoUrl: true,
      companyName: true,
      presentingCategory: true,
      bniCategory: true,
      productServiceVideo: true,
      productPhotos: true,
      displayFirstName: true,
      displayLastName: true,
    },
  },
} as const;

export type ChapterGeneratedSlides = {
  slides: Record<string, SlideData>;
  warnings: Array<{
    code: string;
    slideKey: string;
    configuredCap: number;
    requiredPages: number;
  }>;
};

/**
 * The chapter-scoped generated-data source for normal preview and export.
 * It performs no persistence and never falls back to ppt-service state.
 */
export async function buildChapterGeneratedSlides(
  chapterId: string,
  body: { meetingDate?: string; weeklyMembers?: string[] },
  cutoff?: Date,
  options?: { samplePlaceholders?: boolean },
): Promise<ChapterGeneratedSlides> {
  const members = await prisma.member.findMany({
    where: { status: "ACTIVE", chapterId },
    select: MEMBER_SELECT,
  });
  const slides: Record<string, SlideData> = {};
  if (options?.samplePlaceholders) {
    await buildDesignationSlides(slides, chapterId, { samplePlaceholders: true });
  } else {
    await buildDesignationSlides(slides, chapterId);
  }
  const seatingMembers = await loadPublishedSeatingMembers(chapterId);
  const warnings = await buildRulesBasedSlides(
    slides,
    chapterId,
    members as MemberForSlide[],
    body,
    seatingMembers as MemberForSlide[] | null,
    cutoff,
  );
  await buildDataDrivenSlides(slides, members as MemberForSlide[], body, chapterId);
  return { slides, warnings };
}

const ROLE_MANAGED_KEYS = new Set([
  "_designation_layout_count",
  "name",
  "subtitle",
  "photo",
  "people",
  "rows",
  "company",
  "category",
  "members",
]);

const GENERATOR_CONSUMED_CONFIG_KEYS = new Set(["sponsor_videos"]);

const RECOGNITION_KEYS = new Set([
  "slide_18_silver_club", "slide_18b_gold_club", "slide_19_vilfredo_club",
  "slide_20_double_diamond_club", "slide_20a_triple_diamond_club",
  "slide_20b_four_diamonds_club", "slide_21_green_smiley",
]);
const RECOGNITION_MANAGED_KEYS = new Set([
  ...ROLE_MANAGED_KEYS, "memberFields", "memberCardFacts", "roleDisplayMode",
]);

type GeneratedSlideDefinition = {
  slideKey: string;
  config: unknown;
  statsConfigVersion?: number | null;
};

/**
 * Applies the Slide Manager's saved content with the exact role-data ownership
 * rules used by export. The mutation also reaches overflow pages, so normal
 * and draft preview show the same content as their generated deck.
 */
export type ApplyGeneratedConfigOptions = {
  centralStats?: PlatformCentralStats;
};

export function applyGeneratedSlideDefinitionConfig(
  slides: Record<string, SlideData>,
  definitions: GeneratedSlideDefinition[],
  options?: ApplyGeneratedConfigOptions,
): void {
  for (const definition of definitions) {
    // An explicitly empty assignment source cannot fall back to saved people.
    // Missing mappings and genuinely config-backed slides keep their fallback.
    if (isEmptyDesignationSlide(slides, definition.slideKey)) continue;
    const config = definition.config;
    if (hasStatsCards(definition.slideKey, config)) {
      // C+: card containers and their contents reach the existing Python path
      // unchanged, including its empty/malformed behavior. No central dependency.
      slides[definition.slideKey] = { ...(slides[definition.slideKey] ?? {}), ...(config as Record<string, unknown>) };
      delete slides[definition.slideKey]._k61_complete_stats;
      continue;
    }
    if (isStatsSlideKey(definition.slideKey)) {
      slides[definition.slideKey] = {
        ...(slides[definition.slideKey] ?? {}),
        ...requireResolvedStats(resolveEffectiveStatsSlideConfig(definition.slideKey, config, options?.centralStats ?? { available: false }, definition.statsConfigVersion ?? 0)),
      };
      continue;
    }
    if (!config || typeof config !== "object" || Array.isArray(config)) continue;
    const configObject = config as Record<string, unknown>;

    const spec = SLIDE_SPEC_MAP.get(definition.slideKey);
    const baseKey = definition.slideKey.replace(/__\d+$/, "");
    if (Object.keys(configObject).length === 0) continue;

    const recognition = RECOGNITION_KEYS.has(baseKey);
    // An absent recognition group must stay absent, even with saved people.
    if (recognition && !slides[definition.slideKey]) continue;
    let effectiveConfig: Record<string, unknown> = configObject;
    if (recognition || spec?.type === "DESIGNATION" || baseKey === "slide_37_champions") {
      const generated = slides[definition.slideKey] ?? {};
      effectiveConfig = {};
      for (const [key, value] of Object.entries(configObject)) {
        if (spec?.type === "DESIGNATION" && GENERATOR_CONSUMED_CONFIG_KEYS.has(key)) continue;
        if (recognition && RECOGNITION_MANAGED_KEYS.has(key)) continue;
        if (spec?.type === "DESIGNATION" && ROLE_MANAGED_KEYS.has(key) && key in generated) continue;
        if (baseKey === "slide_37_champions" &&
          (key === "_champion_source" || (key === "title" && generated._champion_source === "PALMS"))) continue;
        effectiveConfig[key] = value;
      }
    }

    if (definition.slideKey === "slide_58_referral_last_month") {
      if (configObject.fetchMode === "manual") {
        slides[definition.slideKey] = {
          ...(slides[definition.slideKey] ?? { title: "Referral Passed Last Month" }),
          ...(configObject.title ? { title: String(configObject.title) } : {}),
          ...(configObject.value !== undefined && configObject.value !== ""
            ? { value: String(configObject.value) }
            : {}),
          ...(configObject.showTimer !== undefined ? { showTimer: configObject.showTimer } : {}),
        };
      } else if (configObject.showTimer !== undefined && slides[definition.slideKey]) {
        slides[definition.slideKey].showTimer = configObject.showTimer;
      }
      continue;
    }

    slides[definition.slideKey] = {
      ...(slides[definition.slideKey] ?? {}),
      ...effectiveConfig,
    };

    const overflowPrefix = `${definition.slideKey}__`;
    for (const key of Object.keys(slides)) {
      if (!key.startsWith(overflowPrefix)) continue;
      if (!/^\d+$/.test(key.slice(overflowPrefix.length))) continue;
      slides[key] = { ...(slides[key] ?? {}), ...effectiveConfig };
    }
  }
}
