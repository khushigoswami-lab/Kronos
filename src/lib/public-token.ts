import { prisma } from "@/lib/prisma";

export async function resolveChapterByToken(token: string) {
  if (!token || token.length < 10) return null;

  const chapter = await prisma.chapter.findUnique({
    where: { publicToken: token },
    select: { id: true, name: true, meetingDay: true, membershipFee: true, currency: true },
  });

  return chapter;
}
