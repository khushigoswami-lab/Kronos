import { notFound } from "next/navigation";
import { resolveChapterByToken } from "@/lib/public-token";
import { prisma } from "@/lib/prisma";
import { MemberSelector } from "./MemberSelector";

export default async function ProfileTokenPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;

  const chapter = await resolveChapterByToken(token);
  if (!chapter) notFound();

  const members = await prisma.member.findMany({
    where: { chapterId: chapter.id, status: "ACTIVE" },
    select: {
      id: true,
      firstName: true,
      lastName: true,
      company: true,
      category: true,
    },
    orderBy: [{ firstName: "asc" }, { lastName: "asc" }],
  });

  const memberList = members.map((m) => ({
    id: m.id,
    name: `${m.firstName} ${m.lastName}`,
    company: m.company,
    category: m.category,
  }));

  return (
    <MemberSelector
      chapterName={chapter.name}
      token={token}
      members={memberList}
    />
  );
}
