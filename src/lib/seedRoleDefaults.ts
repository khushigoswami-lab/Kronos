import { Prisma, PrismaClient, RoleFrequency, SlideType, SlideDisplayMode } from "@prisma/client";
import { SLIDE_CATALOG, DEFAULT_STARTER_SLIDE_KEYS } from "./ppt-slides";
// Pure-data role definitions live in role-defaults.mjs so they can be
// imported by `node --test` unit tests without dragging in @prisma/client.
import { DEFAULT_ROLES as DEFAULT_ROLES_DATA, missingDefaultRoles } from "./role-defaults";

type DisplayMode = "ROLE_TITLE" | "COMPANY_INFO" | "MEMBER_NAME";

interface DefaultRole {
  name: string;
  slug: string;
  allowMultiple: boolean;
  frequency: RoleFrequency;
  displayMode: DisplayMode; // Smart default for this role's slide subtitle
  maxPerSlide?: number;
  maxSlidePages?: number;
  slideMappings: { slideId: string; displayOrder: number; templateKey?: string }[];
}

export type DefaultRoleSeed = DefaultRole;

const DEFAULT_ROLES: DefaultRole[] = DEFAULT_ROLES_DATA as DefaultRole[];

// Works with both PrismaClient and transaction client
type PrismaTransactionClient = Prisma.TransactionClient | PrismaClient;

export async function seedDefaultRoles(
  prisma: PrismaTransactionClient,
  chapterId: string,
  options?: { roles?: DefaultRole[]; displayOrderStart?: number },
) {
  const rolesToSeed = options?.roles ?? DEFAULT_ROLES;
  const displayOrderStart = options?.displayOrderStart ?? 1;
  for (let i = 0; i < rolesToSeed.length; i++) {
    const role = rolesToSeed[i];
    const created = await prisma.roleDefinition.create({
      data: {
        chapterId,
        name: role.name,
        slug: role.slug,
        allowMultiple: role.allowMultiple,
        frequency: role.frequency,
        displayMode: role.displayMode as SlideDisplayMode,
        displayOrder: displayOrderStart + i,
        ...(role.maxPerSlide !== undefined ? { maxPerSlide: role.maxPerSlide } : {}),
        ...(role.maxSlidePages !== undefined ? { maxSlidePages: role.maxSlidePages } : {}),
      },
    });

    if (role.slideMappings.length > 0) {
      await prisma.roleSlideMapping.createMany({
        data: role.slideMappings.map((m) => ({
          roleDefinitionId: created.id,
          chapterId,
          slideId: m.slideId,
          displayOrder: m.displayOrder,
          ...(m.templateKey !== undefined ? { templateKey: m.templateKey } : {}),
          displayMode: role.displayMode as SlideDisplayMode,
        })),
      });
    }
  }
}

export async function seedMissingDefaultRoles(
  prisma: PrismaTransactionClient,
  chapterId: string,
): Promise<{ added: number; slugs: string[] }> {
  const existing = await prisma.roleDefinition.findMany({
    where: { chapterId },
    select: { slug: true, displayOrder: true },
  });
  const missing = missingDefaultRoles(existing.map((row) => row.slug)) as DefaultRole[];
  if (missing.length === 0) {
    return { added: 0, slugs: [] };
  }
  const maxOrder = existing.reduce((max, row) => Math.max(max, row.displayOrder), 0);
  await seedDefaultRoles(prisma, chapterId, {
    roles: missing,
    displayOrderStart: maxOrder + 1,
  });
  return { added: missing.length, slugs: missing.map((role) => role.slug) };
}

/**
 * Seed default slides from SLIDE_CATALOG into SlideDefinition for a chapter.
 * On first run: creates all slides, but only the curated DEFAULT_STARTER_SLIDE_KEYS
 * land enabled — a fresh chapter has no theme/logo/sequence yet, so the rest of
 * the catalog is seeded disabled rather than dumping the full deck on them.
 * On subsequent runs: adds any NEW slides from catalog that don't exist yet (appended at end).
 * Never removes or modifies existing slides (preserves chapter customization).
 */
export async function seedDefaultSlides(prisma: PrismaTransactionClient, chapterId: string) {
  const existing = await prisma.slideDefinition.findMany({
    where: { chapterId },
    select: { slideKey: true, displayOrder: true },
  });

  if (existing.length === 0) {
    // First time: create all slides, starter set enabled, rest disabled
    await prisma.slideDefinition.createMany({
      data: SLIDE_CATALOG.map((slide, index) => ({
        chapterId,
        slideKey: slide.id,
        label: slide.label,
        slideType: slide.type as SlideType,
        section: slide.section,
        // DESIGNATION slides have no catalog templateKey — they derive it
        // from RoleSlideMapping.templateKey. Store "" here to keep the DB
        // column NOT NULL happy; the generator never reads this for
        // DESIGNATION rows (it uses the mapping-level value).
        templateKey: slide.templateKey ?? "",
        displayOrder: index + 1,
        isEnabled: DEFAULT_STARTER_SLIDE_KEYS.has(slide.id),
        isCustom: false,
        config: {},
      })),
    });
    return;
  }

  // Sync: add any new slides that aren't in the chapter yet
  const existingKeys = new Set(existing.map((s) => s.slideKey));
  const maxOrder = Math.max(...existing.map((s) => s.displayOrder), 0);
  const newSlides = SLIDE_CATALOG.filter((s) => !existingKeys.has(s.id));

  if (newSlides.length > 0) {
    await prisma.slideDefinition.createMany({
      data: newSlides.map((slide, index) => ({
        chapterId,
        slideKey: slide.id,
        label: slide.label,
        slideType: slide.type as SlideType,
        section: slide.section,
        // DESIGNATION slides have no catalog templateKey — they derive it
        // from RoleSlideMapping.templateKey. Store "" here to keep the DB
        // column NOT NULL happy; the generator never reads this for
        // DESIGNATION rows (it uses the mapping-level value).
        templateKey: slide.templateKey ?? "",
        displayOrder: maxOrder + index + 1,
        // Default-enable rule:
        //   • templateKey === "video"  → false (sponsor-video slides need an
        //     uploaded asset to be useful; surface them disabled so the
        //     chapter consciously enables once the video is loaded).
        //   • everything else → true. external_pptx slides render fine with
        //     a "No presentation uploaded" placeholder; DESIGNATION slides
        //     fall back to role-mapping logic; static/data slides need no
        //     opt-in. Defaulting to false stranded these in past syncs.
        isEnabled: defaultEnabledForNewSlide(slide.templateKey ?? ""),
        isCustom: false,
        config: {},
      })),
    });
  }
}

/**
 * Decide whether a newly-synced catalog slide should land enabled or disabled
 * for an existing chapter. Sponsor-video slides require an upload to be
 * useful, so they default to disabled. Everything else (DESIGNATION,
 * external_pptx, static, etc.) defaults to enabled so the chapter doesn't
 * have to flip a toggle to discover the new slide.
 */
function defaultEnabledForNewSlide(templateKey: string): boolean {
  return templateKey !== "video" && templateKey !== "traffic_lights" && templateKey !== "blank";
}
