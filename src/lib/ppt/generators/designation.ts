import { prisma } from "@/lib/prisma";
import { SlideData, DisplayMode, buildSlideData } from "../types";
import { distributeEvenly } from "./distribute-evenly";
import { resolveTemplateKey } from "../slide-template-lookup";

// Re-export so callers can import the algorithm from the designation module
// (handy for tests and for future consumers that already import from here).
export { distributeEvenly };

// Templates that render a list of members and therefore support overflow
// splitting across multiple slides.
const MULTI_MEMBER_TEMPLATES = new Set<string>(["multi_person", "grid"]);

/**
 * Build slides for all designation-based roles.
 * Reads ChapterDesignation + RoleDefinition + RoleSlideMapping from DB.
 * Returns the auto-filled role names for UI feedback.
 */
export async function buildDesignationSlides(
  slides: Record<string, SlideData>,
  chapterId: string
): Promise<string[]> {
  const roleDesignations = await prisma.chapterDesignation.findMany({
    where: { chapterId },
    include: {
      member: {
        select: {
          firstName: true, lastName: true, company: true, category: true,
          profile: {
            select: {
              memberPhotoUrl: true, companyLogoUrl: true, companyName: true,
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

  // Group by role definition. Attach the per-assignment `title` onto each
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

  // Build slides dynamically from mappings
  const autoFilledRoles: string[] = [];
  for (const [, { role, members: roleMembers }] of byRoleDef) {
    if (role.slideMappings.length > 0) {
      autoFilledRoles.push(role.name);
    }
    for (const mapping of role.slideMappings) {
      // Template key comes from the catalog (SLIDE_CATALOG), not from the DB.
      // RoleSlideMapping.slideTemplateKey is stale in prod (single_person/
      // multi_person) while the catalog has moved to grid/side_by_side/
      // committee/image_slide. The catalog is the single source of truth.
      // Skip mappings whose slideId is no longer in the catalog.
      const templateKey = resolveTemplateKey(mapping.slideId);
      if (!templateKey) continue;

      // Role-level displayMode is the authoritative source of truth.
      // Slide-mapping-level displayMode is retained as a legacy fallback
      // for records where the role-level field is somehow unset.
      const displayMode =
        (role.displayMode as DisplayMode) ||
        (mapping.displayMode as DisplayMode) ||
        "COMPANY_INFO";
      const supportsSplit = MULTI_MEMBER_TEMPLATES.has(templateKey);

      if (supportsSplit && roleMembers.length > role.maxPerSlide) {
        // Overflow: distribute members evenly across derived slide IDs.
        // First chunk keeps the original slideId (preserves backward compat
        // for roles that don't overflow); subsequent chunks use `__2`, `__3`, …
        const chunkSizes = distributeEvenly(roleMembers.length, role.maxPerSlide);
        let offset = 0;
        chunkSizes.forEach((size, index) => {
          const chunk = roleMembers.slice(offset, offset + size);
          offset += size;
          const slideKey = index === 0 ? mapping.slideId : `${mapping.slideId}__${index + 1}`;
          slides[slideKey] = buildSlideData(
            templateKey,
            chunk,
            role.name,
            displayMode
          );
        });
      } else {
        // Single-slide templates (single_person, side_by_side, committee)
        // or multi-member templates that fit within maxPerSlide.
        slides[mapping.slideId] = buildSlideData(
          templateKey,
          roleMembers,
          role.name,
          displayMode
        );
      }
    }
  }

  return autoFilledRoles;
}
