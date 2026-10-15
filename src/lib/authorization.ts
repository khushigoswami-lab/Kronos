import { prisma } from "@/lib/prisma";
import { userCanAccessChapter } from "@/lib/chapter-access";

export interface SessionUser {
  id: string;
  role: "SUPER_ADMIN" | "CHAPTER_ADMIN" | "LT_MEMBER" | string;
  chapterId?: string | null;
  memberId?: string | null;
  designations?: string[];
  allowedPages?: string[];
}

export const ROLE_SLUGS = {
  PRESIDENT: "president",
  VP: ["vice-president", "vp"],
  SHOWRUNNER: "showrunner",
  ATTENDANCE: ["attendance-coordinator", "attendance"],
  SECRETARY: ["secretary-treasurer", "secretary"],
  EDUCATION: ["education-coordinator", "education"],
  VISITOR_HOST: ["visitor-host"],
} as const;

/**
 * Checks if a user is a Super Admin or the chapter operator (Chapter Admin with access).
 */
export async function isChapterOperator(
  user: SessionUser | null | undefined,
  chapterId: string,
): Promise<boolean> {
  if (!user) return false;
  if (user.role === "SUPER_ADMIN") return true;
  if (user.role !== "CHAPTER_ADMIN" || !user.id) return false;
  return userCanAccessChapter(user.id, user.role, chapterId, user.chapterId);
}

/** @deprecated Use isChapterOperator (async). Sync check against JWT chapterId only. */
export function isChapterOperatorSync(
  user: SessionUser | null | undefined,
  chapterId: string,
): boolean {
  if (!user) return false;
  if (user.role === "SUPER_ADMIN") return true;
  if (user.chapterId !== chapterId) return false;
  return user.role === "CHAPTER_ADMIN";
}

/**
 * Checks whether a user holds any of the required role designations within the given chapter.
 * Super Admins and unlinked Chapter Admins (operators) bypass designation restrictions.
 */
export async function hasDesignation(
  user: SessionUser | null | undefined,
  chapterId: string,
  allowedSlugs: string | readonly string[],
): Promise<boolean> {
  if (!user) return false;
  if (user.role === "SUPER_ADMIN") return true;
  if (!(await userCanAccessChapter(user.id, user.role, chapterId, user.chapterId))) return false;

  const slugs: string[] = Array.isArray(allowedSlugs) ? [...allowedSlugs] : [allowedSlugs];

  // Resolve memberId: use user.memberId if defined; otherwise check DB for linked member
  let memberId = user.memberId;
  if (memberId === undefined && prisma?.user?.findUnique) {
    try {
      const dbUser = await prisma.user.findUnique({
        where: { id: user.id },
        select: { memberId: true },
      });
      memberId = dbUser?.memberId ?? null;
    } catch {
      memberId = null;
    }
  }

  // Operator accounts (not linked to a member) have full administrative power
  if (user.role === "CHAPTER_ADMIN" && !memberId) {
    return true;
  }

  if (!memberId) {
    return false;
  }

  // JWT designation labels are presentation hints, never a private capability.
  // A linked identity must still be active and owned by this explicit chapter.
  const member = await prisma.member.findFirst({
    where: { id: memberId, chapterId, status: "ACTIVE" },
    select: { id: true },
  });
  if (!member) return false;

  // Database verification: check active ChapterDesignation records
  if (prisma?.chapterDesignation?.count) {
    const count = await prisma.chapterDesignation.count({
      where: {
        chapterId,
        memberId,
        roleDefinition: {
          chapterId,
          slug: { in: slugs },
          isActive: true,
        },
      },
    });

    return count > 0;
  }

  return false;
}

/**
 * Resolves full permissions matrix for a user in a specific chapter.
 */
export async function resolveChapterUserPermissions(
  user: SessionUser | null | undefined,
  chapterId: string,
) {
  const deniedPermissions = {
      canManageChapter: false,
      canManageLtUsers: false,
      canManageRoles: false,
      canReviewProfiles: false,
      canManageAttendance: false,
      canCompleteMeeting: false,
      canManageShowrunner: false,
      canManagePresidentDashboard: false,
      designations: [] as string[],
    };
  if (!user || (user.role !== "SUPER_ADMIN" && !(await userCanAccessChapter(user.id, user.role, chapterId, user.chapterId)))) {
    return deniedPermissions;
  }

  // LT page grants cannot restore private write capabilities after its linked
  // member leaves this chapter. Core chapter read authority is handled separately.
  if (user.role === "LT_MEMBER") {
    const memberId = user.memberId ?? (await prisma.user.findUnique({
      where: { id: user.id }, select: { memberId: true },
    }))?.memberId;
    const member = memberId ? await prisma.member.findFirst({
      where: { id: memberId, chapterId, status: "ACTIVE" }, select: { id: true },
    }) : null;
    if (!member) return deniedPermissions;
  }

  const isOp = await isChapterOperator(user, chapterId);
  if (isOp) {
    return {
      canManageChapter: true,
      canManageLtUsers: true,
      canManageRoles: true,
      canReviewProfiles: true,
      canManageAttendance: true,
      canCompleteMeeting: true,
      canManageShowrunner: true,
      canManagePresidentDashboard: true,
      designations: user.designations ?? [],
    };
  }

  // LT_MEMBER permissions based on allowedPages (if set) or active designations fallback
  const allowedPages = user.allowedPages;
  const hasPagePermissions = Array.isArray(allowedPages) && allowedPages.length > 0;

  const [
    canReviewProfiles,
    canManageAttendance,
    canCompleteMeeting,
    canManageShowrunner,
    canManagePresidentDashboard,
  ] = hasPagePermissions
    ? [
        allowedPages.includes("/profile-reviews"),
        allowedPages.includes("/attendance"),
        allowedPages.includes("/post-meeting"),
        allowedPages.includes("/showrunner"),
        allowedPages.includes("/president-dashboard"),
      ]
    : await Promise.all([
        hasDesignation(user, chapterId, ROLE_SLUGS.VP),
        hasDesignation(user, chapterId, [...ROLE_SLUGS.ATTENDANCE, ...ROLE_SLUGS.VP]),
        hasDesignation(user, chapterId, ROLE_SLUGS.PRESIDENT),
        hasDesignation(user, chapterId, ROLE_SLUGS.SHOWRUNNER),
        hasDesignation(user, chapterId, [
          ROLE_SLUGS.PRESIDENT,
          ...ROLE_SLUGS.VP,
          ROLE_SLUGS.SHOWRUNNER,
          ...ROLE_SLUGS.SECRETARY,
          ...ROLE_SLUGS.ATTENDANCE,
          ...ROLE_SLUGS.EDUCATION,
          ...ROLE_SLUGS.VISITOR_HOST,
        ]),
      ]);

  return {
    canManageChapter: false,
    canManageLtUsers: false,
    canManageRoles: canManageShowrunner || (hasPagePermissions ? allowedPages.includes("/assignments") : false),
    canReviewProfiles,
    canManageAttendance,
    canCompleteMeeting,
    canManageShowrunner,
    canManagePresidentDashboard,
    designations: user.designations ?? [],
  };
}
