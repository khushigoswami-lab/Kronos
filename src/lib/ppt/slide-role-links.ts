import { prisma } from "@/lib/prisma";

export type SlideRoleLink = {
  roleId: string;
  roleName: string;
  isActive: boolean;
  memberCount: number;
};

/**
 * The chapter-scoped source of truth for role-to-slide links.
 *
 * RoleSlideMapping stores a slideKey rather than a SlideDefinition relation,
 * so filter mappings through the chapter's current definitions. This avoids
 * reporting stale links and makes custom definitions first-class consumers.
 */
export async function loadSlideRoleLinks(chapterId: string): Promise<Map<string, SlideRoleLink[]>> {
  const [definitions, mappings] = await Promise.all([
    prisma.slideDefinition.findMany({
      where: { chapterId },
      select: { slideKey: true },
    }),
    prisma.roleSlideMapping.findMany({
      where: { chapterId },
      include: {
        roleDefinition: {
          select: {
            id: true,
            name: true,
            isActive: true,
            _count: { select: { designations: { where: { chapterId } } } },
          },
        },
      },
    }),
  ]);

  const knownSlideKeys = new Set(definitions.map((definition) => definition.slideKey));
  const linksBySlideKey = new Map<string, SlideRoleLink[]>();
  for (const mapping of mappings) {
    if (!knownSlideKeys.has(mapping.slideId)) continue;
    const links = linksBySlideKey.get(mapping.slideId) ?? [];
    links.push({
      roleId: mapping.roleDefinition.id,
      roleName: mapping.roleDefinition.name,
      isActive: mapping.roleDefinition.isActive,
      memberCount: mapping.roleDefinition._count.designations,
    });
    linksBySlideKey.set(mapping.slideId, links);
  }
  return linksBySlideKey;
}
