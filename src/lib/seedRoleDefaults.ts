import { Prisma, PrismaClient, RoleFrequency, SlideType, SlideDisplayMode } from "@prisma/client";
import { SLIDE_CATALOG, DEFAULT_STARTER_SLIDE_KEYS } from "./ppt-slides";
// Pure-data role definitions live in role-defaults.mjs so they can be
// imported by `node --test` unit tests without dragging in @prisma/client.
import { DEFAULT_ROLES as DEFAULT_ROLES_DATA, missingDefaultRoles } from "./role-defaults";
import {
  planCatalogManagedStarterLayouts,
  planManagedStarterLayouts,
} from "./ppt/managed-starter-layouts";
import { defaultLayoutName, legacyDefaultLayoutNames } from "./ppt/layout-defaults";
import { masterLayoutDocumentSchema } from "./ppt/master-layout";
import { TEMPLATE_KEYS } from "./ppt/template-slots";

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

export interface EnsureManagedStarterLayoutsOptions {
  actorUserId?: string;
  fallbackToCatalog?: boolean;
  skipExistingTemplateKeys?: boolean;
}

export interface EnsureManagedStarterLayoutsResult {
  created: number;
  skipped: number;
  repaired: number;
}

/**
 * Idempotently ensure a chapter has its `BNI — ...` managed starter layouts
 * and non-destructively link any unlinked, non-archived SlideDefinition rows
 * (`masterLayoutId === null` and `appliedLayoutSnapshot === null`).
 * Never overwrites or links a modified same-name MasterLayout collision.
 */
export async function ensureManagedStarterLayoutsAndLinks(
  prisma: PrismaTransactionClient,
  chapterId: string,
  options?: EnsureManagedStarterLayoutsOptions,
): Promise<EnsureManagedStarterLayoutsResult> {
  const slides = await prisma.slideDefinition.findMany({
    where: { chapterId },
    select: {
      id: true,
      slideKey: true,
      templateKey: true,
      masterLayoutId: true,
      appliedLayoutSnapshot: true,
      isArchived: true,
    },
  });

  const roleMappings = await prisma.roleSlideMapping.findMany({
    where: { chapterId },
    select: {
      slideId: true,
      templateKey: true,
    },
  });

  const planned =
    slides.length > 0
      ? planManagedStarterLayouts({ slides, roleMappings })
      : options?.fallbackToCatalog
        ? planCatalogManagedStarterLayouts()
        : [];

  if (planned.length === 0) {
    return { created: 0, skipped: 0, repaired: 0 };
  }

  let plansToCreate = planned;
  let skipped = 0;

  if (options?.skipExistingTemplateKeys) {
    const existingLayouts = await prisma.masterLayout.findMany({
      where: { chapterId },
      select: { name: true, document: true },
    });
    const existingNames = new Set(existingLayouts.map((e) => e.name));
    const existingTemplateKeys = new Set(
      existingLayouts.flatMap((layout) => {
        const parsed = masterLayoutDocumentSchema.safeParse(layout.document);
        return parsed.success && parsed.data.templateKey ? [parsed.data.templateKey] : [];
      }),
    );
    const legacyDefaultTemplateKeys = new Set<string>(
      TEMPLATE_KEYS.filter(
        (templateKey) =>
          existingNames.has(defaultLayoutName(templateKey)) ||
          legacyDefaultLayoutNames(templateKey).some((name) => existingNames.has(name)),
      ),
    );

    plansToCreate = planned.filter((plan) => {
      const tk = plan.document.templateKey;
      if (existingNames.has(plan.name)) return false;
      if (tk && (existingTemplateKeys.has(tk) || legacyDefaultTemplateKeys.has(tk))) return false;
      return true;
    });
    skipped = planned.length - plansToCreate.length;
  }

  let created = 0;
  if (plansToCreate.length > 0) {
    const createResult = await prisma.masterLayout.createMany({
      data: plansToCreate.map((plan) => ({
        chapterId,
        name: plan.name,
        document: plan.document as unknown as Prisma.InputJsonValue,
        schemaVersion: 1,
        ...(options?.actorUserId
          ? { createdBy: options.actorUserId, updatedBy: options.actorUserId }
          : {}),
      })),
      skipDuplicates: true,
    });
    created = typeof createResult?.count === "number" ? createResult.count : plansToCreate.length;
    skipped += Math.max(0, plansToCreate.length - created);
  }

  let repaired = 0;
  if (slides.length > 0) {
    const fetchedLayouts = await prisma.masterLayout.findMany({
      where: {
        chapterId,
        name: { in: planned.map((p) => p.name) },
        isArchived: false,
      },
      select: {
        id: true,
        chapterId: true,
        name: true,
        document: true,
        isArchived: true,
      },
    });

    for (const plan of planned) {
      const matchingLayout = fetchedLayouts.find((l) => l.name === plan.name);
      if (!matchingLayout) {
        continue;
      }

      if (!isJsonEqual(matchingLayout.document, plan.document)) {
        // Name collision or modified existing document must remain untouched/unlinked.
        continue;
      }

      const eligibleSlideKeys = [
        ...new Set(
          slides
            .filter(
              (s) =>
                plan.slideKeys.includes(s.slideKey) &&
                !s.isArchived &&
                s.masterLayoutId === null &&
                s.appliedLayoutSnapshot === null,
            )
            .map((s) => s.slideKey),
        ),
      ];

      if (eligibleSlideKeys.length === 0) {
        continue;
      }

      const updateResult = await prisma.slideDefinition.updateMany({
        where: {
          chapterId,
          slideKey: { in: eligibleSlideKeys },
          masterLayoutId: null,
          appliedLayoutSnapshot: { equals: Prisma.DbNull },
          isArchived: false,
        },
        data: {
          masterLayoutId: matchingLayout.id,
          appliedLayoutSnapshot: plan.document as unknown as Prisma.InputJsonValue,
        },
      });
      repaired += typeof updateResult?.count === "number" ? updateResult.count : eligibleSlideKeys.length;
    }
  }

  return { created, skipped, repaired };
}

/**
 * Plan and create starter MasterLayout rows for a chapter and link eligible
 * unlinked SlideDefinition rows to their corresponding layout and snapshot.
 */
export async function seedStarterMasterLayouts(prisma: PrismaTransactionClient, chapterId: string): Promise<void> {
  await ensureManagedStarterLayoutsAndLinks(prisma, chapterId);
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
      skipDuplicates: true,
    });

    await ensureManagedStarterLayoutsAndLinks(prisma, chapterId);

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

function isJsonEqual(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (a === null || b === null || typeof a !== "object" || typeof b !== "object") return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  if (Array.isArray(a) && Array.isArray(b)) {
    if (a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) {
      if (!isJsonEqual(a[i], b[i])) return false;
    }
    return true;
  }
  const objA = a as Record<string, unknown>;
  const objB = b as Record<string, unknown>;
  const keysA = Object.keys(objA);
  const keysB = Object.keys(objB);
  if (keysA.length !== keysB.length) return false;
  for (const key of keysA) {
    if (!Object.prototype.hasOwnProperty.call(objB, key)) return false;
    if (!isJsonEqual(objA[key], objB[key])) return false;
  }
  return true;
}
