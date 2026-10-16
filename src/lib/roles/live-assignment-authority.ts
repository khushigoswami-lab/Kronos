import type { Prisma } from "@prisma/client";
import { RoleSlideLinkError } from "../ppt/role-slide-link-preview";

/** Recheck assignment authority after acquiring locks in chapter -> actor order. */
export async function lockLiveAssignmentAuthority(tx: Prisma.TransactionClient, chapterId: string, userId: string): Promise<boolean> {
  const chapters = await tx.$queryRaw<{ id: string; status: string }[]>`SELECT "id", "status" FROM "Chapter" WHERE "id" = ${chapterId} FOR UPDATE`;
  if (chapters.length !== 1) throw new RoleSlideLinkError("Chapter not found", 404);
  if (chapters[0].status !== "ACTIVE") throw new RoleSlideLinkError("Chapter is not active", 403);
  await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${userId} FOR UPDATE`;
  const user = await tx.user.findUnique({ where: { id: userId }, select: {
    role: true, status: true, activationPending: true, chapterId: true, memberId: true, allowedPages: true,
  } });
  const denied = () => new RoleSlideLinkError("Assignment authority changed. Refresh and retry.", 403);
  if (!user || user.status !== "ACTIVE" || user.activationPending) throw denied();
  if (user.role === "SUPER_ADMIN") return true;
  if (user.chapterId !== chapterId && !await tx.userChapterAccess.findUnique({ where: { userId_chapterId: { userId, chapterId } }, select: { id: true } })) throw denied();
  if (user.role === "CHAPTER_ADMIN") return true;
  if (user.role !== "LT_MEMBER" || !user.memberId) throw denied();
  const member = await tx.member.findFirst({ where: { id: user.memberId, chapterId, status: "ACTIVE" }, select: { id: true } });
  if (!member) throw denied();
  if (user.allowedPages.includes("/showrunner")) return false;
  const showrunner = await tx.chapterDesignation.count({ where: { chapterId, memberId: user.memberId,
    roleDefinition: { chapterId, slug: "showrunner", isActive: true },
  } });
  if (!showrunner) throw denied();
  return false;
}
