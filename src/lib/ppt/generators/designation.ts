import { prisma } from "@/lib/prisma";
import { CANONICAL_DESIGNATION_TEMPLATES, SLIDE_SPEC_MAP } from "@/lib/ppt-slides";
import { type SlideData, type DisplayMode, buildSlideData, resolveUploadPath } from "../types";
import { distributeEvenly } from "./distribute-evenly";
import {
  buildDesignationSlidesCore,
  SINGLE_MEMBER_TEMPLATES,
  MULTI_MEMBER_TEMPLATES,
  SPONSOR_SEQUENCE_TEMPLATES,
} from "./designation-core.mjs";
import { resolveMaxSlidePages } from "../resolve-max-slide-pages.mjs";
import { applySamplePlaceholders } from "./sample-placeholders.mjs";

// Re-export so callers can import helpers from the designation module
// (handy for tests and for future consumers that already import from here).
export {
  distributeEvenly,
  SINGLE_MEMBER_TEMPLATES,
  MULTI_MEMBER_TEMPLATES,
  SPONSOR_SEQUENCE_TEMPLATES,
};

/**
 * Build slides for all designation-based roles.
 * Reads ChapterDesignation + RoleDefinition + RoleSlideMapping from DB,
 * groups them, then delegates split/expand logic to `buildDesignationSlidesCore`
 * (a pure .mjs module — see that file for split semantics).
 *
 * Returns the auto-filled role names for UI feedback.
 */
export async function buildDesignationSlides(
  slides: Record<string, SlideData>,
  chapterId: string,
  // Sample deck: fill active mapped roles that have no active holder with fake holders.
  // Reads only; every existing caller passes two arguments and is unchanged.
  options?: { samplePlaceholders?: boolean }
): Promise<string[]> {
  const roleDesignations = await prisma.chapterDesignation.findMany({
    where: {
      chapterId,
    },
    include: {
      member: {
        select: {
          id: true,
          status: true,
          firstName: true, lastName: true, company: true, category: true,
          profile: {
            select: {
              memberPhotoUrl: true,
              photoCropX: true, photoCropY: true, photoCropZoom: true,
              companyLogoUrl: true, companyName: true,
              presentingCategory: true, bniCategory: true, productServiceVideo: true,
              displayFirstName: true, displayLastName: true,
            },
          },
        },
      },
      roleDefinition: {
        include: { slideMappings: { orderBy: { displayOrder: "asc" } } },
      },
    },
    orderBy: [
      { roleDefinition: { displayOrder: "asc" } },
      { order: "asc" },
    ],
  });

  // Pre-load every SlideDefinition.config for this chapter into a memoized
  // map. Right now only sponsor_video_sequence consults this (per-slot
  // sponsor videos), but the lookup is generic so future templates with
  // per-slot config can reuse it without another query.
  const slideDefRows = await prisma.slideDefinition.findMany({
    where: { chapterId },
    select: { slideKey: true, config: true },
  });
  const slideConfigByKey = new Map<string, unknown>(
    slideDefRows.map((r) => [r.slideKey, r.config]),
  );

  // Group before filtering members in the core: an all-departed assignment
  // group must remain distinguishable from a missing/config-backed mapping.
  // Attach the per-assignment `title` onto each
  // member so ROLE_TITLE slides can surface the sub-role label ("Go Green
  // Coordinator" etc.) instead of always falling back to the parent role name.
  type RoleDef = typeof roleDesignations[0]["roleDefinition"];
  type BaseMember = typeof roleDesignations[0]["member"];
  type AssignedMember = BaseMember & { subRoleTitle: string | null };

  const byRoleDef = new Map<string, { role: RoleDef; members: AssignedMember[] }>();
  for (const d of roleDesignations) {
    const key = d.roleDefinitionId;
    if (!byRoleDef.has(key)) {
      byRoleDef.set(key, { role: d.roleDefinition, members: [] });
    }
    byRoleDef.get(key)!.members.push({ ...d.member, subRoleTitle: d.title });
  }

  // A persisted mapping remains authoritative after its last assignment is
  // removed. Send that empty role through the core so saved names/photos can
  // never resurrect it in export or preview. Unmapped config-backed slides
  // retain their existing fallback behavior.
  const unassignedMappedRoles = await prisma.roleDefinition.findMany({
    where: { chapterId, slideMappings: { some: { chapterId } }, designations: { none: {} } },
    include: { slideMappings: { orderBy: { displayOrder: "asc" } } },
    orderBy: { displayOrder: "asc" },
  });
  for (const role of unassignedMappedRoles) {
    if (!byRoleDef.has(role.id)) byRoleDef.set(role.id, { role, members: [] });
  }

  const chapterRow = await prisma.chapter.findUnique({
    where: { id: chapterId },
    select: { settings: true },
  });
  const chapterSettings = (chapterRow?.settings ?? {}) as {
    championsMaxSlidePages?: number;
  };
  const chapterChampionsMax =
    typeof chapterSettings.championsMaxSlidePages === "number"
      ? chapterSettings.championsMaxSlidePages
      : undefined;

  const groups = Array.from(byRoleDef.values()).map(({ role, members }) => {
    const championsMapping = role.slideMappings.find((m) => m.templateKey === "champions_auto");
    if (!championsMapping) return { role, members };
    return {
      role: {
        ...role,
        maxSlidePages: resolveMaxSlidePages({
          templateKey: "champions_auto",
          roleMaxSlidePages: role.maxSlidePages,
          chapterChampionsMaxSlidePages: chapterChampionsMax,
        }),
      },
      members,
    };
  });

  const lookupCatalogTemplateKey = (slideId: string) =>
    SLIDE_SPEC_MAP.get(slideId)?.templateKey ??
    CANONICAL_DESIGNATION_TEMPLATES[slideId];
  const finalGroups = options?.samplePlaceholders
    ? applySamplePlaceholders(groups, { lookupCatalogTemplateKey })
    : groups;

  // Delegate to the pure core. `buildSlideData` is typed with DisplayMode but
  // the core is plain JS — the cast is safe because the core only ever passes
  // our own groups back into the injected helpers.
  return buildDesignationSlidesCore(
    slides as Record<string, unknown>,
    finalGroups,
    {
      buildSlideData: (templateKey: string, members: unknown[], roleName: string, displayMode: string, fieldsUnderPhoto?: Parameters<typeof buildSlideData>[4]) =>
        buildSlideData(
          templateKey,
          members as Parameters<typeof buildSlideData>[1],
          roleName,
          displayMode as DisplayMode,
          fieldsUnderPhoto
        ),
      resolveUploadPath,
      lookupCatalogTemplateKey,
      getSlideConfig: (slideId: string) => slideConfigByKey.get(slideId),
    }
  );
}
