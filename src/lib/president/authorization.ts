import { prisma } from "@/lib/prisma";

// ============================================================================
// president authorization — who can manage the President Dashboard and what
// to-do items a user may see.
//
// Rules:
//   - SUPER_ADMIN: full access.
//   - Chapter operator accounts (chapterId matches, NOT linked to a member):
//     full access — they run the chapter even if not role holders themselves.
//   - Chapter users linked to a member that holds ≥1 designation (role
//     holders, e.g. the President): full access.
//   - Chapter users linked to a plain member (no designations): read-only —
//     they see to-do items only per their visibility.
//   - Users of other chapters: no access.
// ============================================================================

export interface PresidentSessionUser {
  id: string;
  role: "SUPER_ADMIN" | "CHAPTER_ADMIN" | string;
  chapterId: string | null | undefined;
}

export interface PresidentAccess {
  /** May create/edit scripts and to-dos, toggle completion. */
  canManage: boolean;
  /** May view ROLE_HOLDERS-only to-do items. */
  canViewRoleHolders: boolean;
  /** Belongs to this chapter (may view ALL_MEMBERS to-do items). */
  canView: boolean;
}

async function isRoleHolderUser(userId: string): Promise<boolean> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      memberId: true,
      member: { select: { designations: { select: { id: true }, take: 1 } } },
    },
  });
  if (!user) return false;
  if (!user.memberId) return true; // operator account — not a member login
  return (user.member?.designations?.length ?? 0) > 0;
}

export async function resolvePresidentAccess(
  chapterId: string,
  user: PresidentSessionUser | null | undefined,
): Promise<PresidentAccess> {
  if (!user) {
    return { canManage: false, canViewRoleHolders: false, canView: false };
  }
  if (user.role === "SUPER_ADMIN") {
    return { canManage: true, canViewRoleHolders: true, canView: true };
  }
  if (user.chapterId !== chapterId) {
    return { canManage: false, canViewRoleHolders: false, canView: false };
  }
  const roleHolder = await isRoleHolderUser(user.id);
  return {
    canManage: roleHolder,
    canViewRoleHolders: roleHolder,
    canView: true,
  };
}
