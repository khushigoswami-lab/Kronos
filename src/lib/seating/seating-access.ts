import { prisma } from "@/lib/prisma";
import { userMayAccessChapterRoute } from "@/lib/chapter-api-access";

type SeatingUser = { id: string; role: string; memberId?: string | null };

/** Mirror the editor's admin/showrunner policy using current chapter role records. */
export async function userMayEditSeating(user: SeatingUser, chapterId: string): Promise<boolean> {
  if (user.role === "SUPER_ADMIN") return true;
  if (!(await userMayAccessChapterRoute(user, chapterId))) return false;
  if (user.role === "CHAPTER_ADMIN") return true;
  if (!user.memberId) return false;
  return Boolean(await prisma.chapterDesignation.findFirst({
    where: {
      chapterId, memberId: user.memberId,
      member: { chapterId, status: "ACTIVE" },
      roleDefinition: { chapterId, slug: "showrunner", isActive: true },
    },
    select: { id: true },
  }));
}
