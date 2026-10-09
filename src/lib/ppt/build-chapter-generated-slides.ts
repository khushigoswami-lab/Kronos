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

const MEMBER_SELECT = {
  id: true,
  createdAt: true,
  firstName: true,
  lastName: true,
  company: true,
  category: true,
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
): Promise<ChapterGeneratedSlides> {
  const members = await prisma.member.findMany({
    where: { status: "ACTIVE", chapterId },
    select: MEMBER_SELECT,
  });
  const slides: Record<string, SlideData> = {};
  await buildDesignationSlides(slides, chapterId);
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

type GeneratedSlideDefinition = {
  slideKey: string;
  config: unknown;
};

/**
 * Applies the Slide Manager's saved content with the exact role-data ownership
 * rules used by export. The mutation also reaches overflow pages, so normal
 * and draft preview show the same content as their generated deck.
 */
export function applyGeneratedSlideDefinitionConfig(
  slides: Record<string, SlideData>,
  definitions: GeneratedSlideDefinition[],
): void {
  for (const definition of definitions) {
    const config = definition.config;
    if (!config || typeof config !== "object" || Array.isArray(config)) continue;
    const configObject = config as Record<string, unknown>;
    if (Object.keys(configObject).length === 0) continue;

    const spec = SLIDE_SPEC_MAP.get(definition.slideKey);
    let effectiveConfig: Record<string, unknown> = configObject;
    if (spec?.type === "DESIGNATION") {
      const generated = slides[definition.slideKey] ?? {};
      effectiveConfig = {};
      for (const [key, value] of Object.entries(configObject)) {
        if (GENERATOR_CONSUMED_CONFIG_KEYS.has(key)) continue;
        if (ROLE_MANAGED_KEYS.has(key) && key in generated) continue;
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
