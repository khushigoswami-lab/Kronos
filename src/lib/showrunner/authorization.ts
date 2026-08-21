import { prisma } from "@/lib/prisma";

// ============================================================================
// Showrunner module authorization — who may run the meeting build and who may
// approve President-data updates.
//
// Rules:
//   - SUPER_ADMIN: full access (manage + approve).
//   - Chapter operator accounts (chapterId matches, NOT linked to a member):
//     full access — they run the chapter even if not role holders themselves.
//   - Chapter users linked to a member holding the "showrunner" designation:
//     full Showrunner access (manage the meeting build, submit proposals).
//   - Chapter users linked to a member holding the "president" designation:
//     may view meeting data and approve/reject proposals, but not manage.
//   - Plain chapter member logins: read-only meeting data access.
//   - Users of other chapters: no access.
// ============================================================================

export interface ShowrunnerSessionUser {
  id: string;
  role: "SUPER_ADMIN" | "CHAPTER_ADMIN" | string;
  chapterId: string | null | undefined;
}

export interface ShowrunnerAccess {
  /** May start/advance meeting builds and submit President update proposals. */
  canManage: boolean;
  /** May view the chapter's meeting data summary. */
  canView: boolean;
  /** May approve/reject President update proposals. */
  isPresident: boolean;
}

/** Designation slugs that grant the showrunner / president capabilities. */
export const SHOWRUNNER_ROLE_SLUG = "showrunner";
export const PRESIDENT_ROLE_SLUG = "president";

/**
 * Whether the user's linked member holds a designation whose role has the
 * given slug. Operator accounts (no memberId) are NOT role holders — callers
 * treat them as privileged separately.
 */
export async function hasDesignationBySlug(
  userId: string,
  slug: string,
): Promise<boolean> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      memberId: true,
      member: {
        select: {
          designations: {
            select: { roleDefinition: { select: { slug: true } } },
          },
        },
      },
    },
  });
  if (!user?.memberId || !user.member) return false;
  return user.member.designations.some((d) => d.roleDefinition.slug === slug);
}

export async function resolveShowrunnerAccess(
  chapterId: string,
  user: ShowrunnerSessionUser | null | undefined,
): Promise<ShowrunnerAccess> {
  if (!user) {
    return { canManage: false, canView: false, isPresident: false };
  }
  if (user.role === "SUPER_ADMIN") {
    return { canManage: true, canView: true, isPresident: true };
  }
  if (user.chapterId !== chapterId) {
    return { canManage: false, canView: false, isPresident: false };
  }
  const record = await prisma.user.findUnique({
    where: { id: user.id },
    select: {
      memberId: true,
      member: {
        select: {
          designations: {
            select: { roleDefinition: { select: { slug: true } } },
          },
        },
      },
    },
  });
  if (!record?.memberId || !record.member) {
    // Operator account (not linked to a member)
    return { canManage: true, canView: true, isPresident: false };
  }
  const isShowrunner = record.member.designations.some(
    (d) => d.roleDefinition.slug === SHOWRUNNER_ROLE_SLUG,
  );
  const isPresident = record.member.designations.some(
    (d) => d.roleDefinition.slug === PRESIDENT_ROLE_SLUG,
  );
  return {
    canManage: isShowrunner,
    canView: true,
    isPresident,
  };
}

/**
 * Who may approve/reject a President update proposal: SUPER_ADMIN, the
 * chapter operator, or the member holding the "president" designation.
 */
export async function resolvePresidentApprover(
  chapterId: string,
  user: ShowrunnerSessionUser | null | undefined,
): Promise<boolean> {
  if (!user) return false;
  if (user.role === "SUPER_ADMIN") return true;
  if (user.chapterId !== chapterId) return false;
  const record = await prisma.user.findUnique({
    where: { id: user.id },
    select: {
      memberId: true,
      member: {
        select: {
          designations: {
            select: { roleDefinition: { select: { slug: true } } },
          },
        },
      },
    },
  });
  if (!record?.memberId || !record.member) return true; // operator account
  return record.member.designations.some(
    (d) => d.roleDefinition.slug === PRESIDENT_ROLE_SLUG,
  );
}
