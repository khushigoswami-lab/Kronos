import { notFound, redirect } from "next/navigation";
import { resolveChapterByToken } from "@/lib/public-token";
import { resolveChapterProfileLogoUrl } from "@/lib/chapter-public-logo";
import { prisma } from "@/lib/prisma";
import { MemberSelector } from "./MemberSelector";

export const dynamic = "force-dynamic";


export default async function ProfileTokenPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;

  const chapter = await resolveChapterByToken(token);
  if (!chapter) notFound();

  // Only the reviewed duplicate chapter landing is consolidated. Existing
  // member/status links continue to resolve their original chapter identity.
  if (chapter.id === "199125fb-203f-43b3-bdd9-6dec7ff78a3e") {
    const canonical = await prisma.chapter.findFirst({
      where: { id: "289a3115-e6a5-4836-af88-f85cf1afc58e", slug: "kronos", status: "ACTIVE" },
      select: { id: true },
    });
    if (!canonical) notFound();
    redirect("/profile/kronos");
  }

  if (chapter.matchedBy === "token") {
    redirect(`/profile/${chapter.slug}`);
  }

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

  const chapterLogoUrl = await resolveChapterProfileLogoUrl({
    id: chapter.id,
    slug: chapter.slug,
    isReferenceChapter: chapter.isReferenceChapter,
  });

  const displayChapterName = chapter.isReferenceChapter
    ? "Kronos"
    : chapter.name.replace(/^Test_/i, "");

  return (
    <MemberSelector
      chapterName={displayChapterName}
      token={token}
      members={memberList}
      chapterLogoUrl={chapterLogoUrl}
    />
  );
}
