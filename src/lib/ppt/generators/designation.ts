import { prisma } from "@/lib/prisma";
import { SlideData, DisplayMode, buildSlideData } from "../types";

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
      { isPrimary: "desc" },
      { order: "asc" },
    ],
  });

  // Group by role definition
  type RoleDef = typeof roleDesignations[0]["roleDefinition"];
  type RoleMember = typeof roleDesignations[0]["member"];

  const byRoleDef = new Map<string, { role: RoleDef; members: RoleMember[] }>();
  for (const d of roleDesignations) {
    const key = d.roleDefinitionId;
    if (!byRoleDef.has(key)) {
      byRoleDef.set(key, { role: d.roleDefinition, members: [] });
    }
    byRoleDef.get(key)!.members.push(d.member);
  }

  // Build slides dynamically from mappings
  const autoFilledRoles: string[] = [];
  for (const [, { role, members: roleMembers }] of byRoleDef) {
    if (role.slideMappings.length > 0) {
      autoFilledRoles.push(role.name);
    }
    for (const mapping of role.slideMappings) {
      slides[mapping.slideId] = buildSlideData(
        mapping.slideTemplateKey,
        roleMembers,
        role.name,
        (mapping.displayMode as DisplayMode) || "COMPANY_INFO"
      );
    }
  }

  return autoFilledRoles;
}
