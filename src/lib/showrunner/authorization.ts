import { prisma } from "@/lib/prisma";

// Showrunner authority is resolved from the current primary account, linked
// active Member, and active chapter-local designation. Session claims identify
// the user only; they never elevate a stale role, chapter, or designation.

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

export const SHOWRUNNER_ROLE_SLUG = "showrunner";
export const PRESIDENT_ROLE_SLUG = "president";

const NO_SHOWRUNNER_ACCESS: ShowrunnerAccess = {
  canManage: false,
  canView: false,
  isPresident: false,
};

async function getLiveChapterUser(userId: string, chapterId: string) {
  return prisma.user.findUnique({
    where: { id: userId },
    select: {
      role: true,
      status: true,
      chapterId: true,
      memberId: true,
      member: {
        select: {
          id: true,
          chapterId: true,
          status: true,
          designations: {
            where: {
              chapterId,
              roleDefinition: { chapterId, isActive: true },
            },
            select: { roleDefinition: { select: { slug: true } } },
          },
        },
      },
    },
  });
}

function isActivePrimaryChapterUser(
  record: Awaited<ReturnType<typeof getLiveChapterUser>>,
  chapterId: string,
): boolean {
  return Boolean(
    record &&
      record.status === "ACTIVE" &&
      (record.role === "SUPER_ADMIN" || record.chapterId === chapterId),
  );
}

function activeRoleSlugs(
  record: NonNullable<Awaited<ReturnType<typeof getLiveChapterUser>>>,
  chapterId: string,
): string[] | null {
  if (
    !record.memberId ||
    !record.member ||
    record.member.chapterId !== chapterId ||
    record.member.status !== "ACTIVE"
  ) {
    return null;
  }
  return record.member.designations.map((designation) => designation.roleDefinition.slug);
}

/**
 * General designation query for non-authorizing displays. Authorization callers
 * must use the chapter-scoped live resolver below.
 */
export async function hasDesignationBySlug(userId: string, slug: string): Promise<boolean> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      status: true,
      memberId: true,
      member: {
        select: {
          status: true,
          designations: {
            where: { roleDefinition: { isActive: true } },
            select: { roleDefinition: { select: { slug: true } } },
          },
        },
      },
    },
  });
  return Boolean(
    user?.status === "ACTIVE" &&
      user.memberId &&
      user.member?.status === "ACTIVE" &&
      user.member.designations.some((designation) => designation.roleDefinition.slug === slug),
  );
}

export async function resolveShowrunnerAccess(
  chapterId: string,
  user: ShowrunnerSessionUser | null | undefined,
): Promise<ShowrunnerAccess> {
  if (!user?.id) return NO_SHOWRUNNER_ACCESS;

  const record = await getLiveChapterUser(user.id, chapterId);
  if (!isActivePrimaryChapterUser(record, chapterId) || !record) {
    return NO_SHOWRUNNER_ACCESS;
  }
  if (record.role === "SUPER_ADMIN") {
    return { canManage: true, canView: true, isPresident: true };
  }
  if (record.role !== "CHAPTER_ADMIN" && record.role !== "LT_MEMBER") {
    return NO_SHOWRUNNER_ACCESS;
  }

  const roleSlugs = activeRoleSlugs(record, chapterId);
  if (!roleSlugs) {
    // Retain the established same-primary operator workflow without allowing
    // an unlinked LT session to impersonate an operator.
    return record.role === "CHAPTER_ADMIN"
      ? { canManage: true, canView: true, isPresident: false }
      : NO_SHOWRUNNER_ACCESS;
  }

  return {
    canManage: roleSlugs.includes(SHOWRUNNER_ROLE_SLUG),
    canView: true,
    isPresident: roleSlugs.includes(PRESIDENT_ROLE_SLUG),
  };
}

/** Who may approve/reject an existing President update proposal. */
export async function resolvePresidentApprover(
  chapterId: string,
  user: ShowrunnerSessionUser | null | undefined,
): Promise<boolean> {
  if (!user?.id) return false;

  const record = await getLiveChapterUser(user.id, chapterId);
  if (!isActivePrimaryChapterUser(record, chapterId) || !record) return false;
  if (record.role === "SUPER_ADMIN") return true;
  if (record.role !== "CHAPTER_ADMIN" && record.role !== "LT_MEMBER") return false;

  const roleSlugs = activeRoleSlugs(record, chapterId);
  if (!roleSlugs) return record.role === "CHAPTER_ADMIN";
  return roleSlugs.includes(PRESIDENT_ROLE_SLUG);
}
