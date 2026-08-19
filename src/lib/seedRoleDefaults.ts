import { Prisma, RoleFrequency, SlideType, SlideDisplayMode } from "@prisma/client";
import { SLIDE_CATALOG, DEFAULT_STARTER_SLIDE_KEYS } from "./ppt-slides";
// Pure-data role definitions live in role-defaults.mjs so they can be
// imported by `node --test` unit tests without dragging in @prisma/client.
// We re-cast the string-literal `frequency` / `displayMode` fields to the
// generated Prisma enum types at the boundary.
import { DEFAULT_ROLES as DEFAULT_ROLES_DATA } from "./role-defaults.mjs";

type DisplayMode = "ROLE_TITLE" | "COMPANY_INFO" | "MEMBER_NAME";

interface DefaultRole {
  name: string;
  slug: string;
  allowMultiple: boolean;
  frequency: RoleFrequency;
  displayMode: DisplayMode; // Smart default for this role's slide subtitle
  maxPerSlide?: number;
  slideMappings: { slideId: string; displayOrder: number; templateKey?: string }[];
}

export type DefaultRoleSeed = DefaultRole;

const DEFAULT_ROLES: DefaultRole[] = DEFAULT_ROLES_DATA as DefaultRole[];

// Works with both PrismaClient and transaction client
type PrismaTransactionClient = Prisma.TransactionClient;

export async function seedDefaultRoles(
  prisma: PrismaTransactionClient,
  chapterId: string,
  options?: { roles?: DefaultRole[] },
) {
  const rolesToSeed = options?.roles ?? DEFAULT_ROLES;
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
        displayOrder: i + 1,
        ...(role.maxPerSlide !== undefined ? { maxPerSlide: role.maxPerSlide } : {}),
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
  return templateKey !== "video";
}
