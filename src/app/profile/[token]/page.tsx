import { cookies } from "next/headers";
import { canAccessPublicChapter } from "@/lib/public-pin";
import { PublicPinGate } from "@/components/public/PublicPinGate";
import { notFound, redirect } from "next/navigation";
import { resolveChapterByToken } from "@/lib/public-token";
import { resolveChapterProfileLogoUrl } from "@/lib/chapter-public-logo";
import { resolvePublicProfileChapterAlias } from "@/lib/profile-chapter-alias";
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
  if (!canAccessPublicChapter(await cookies(), chapter)) {
    return <PublicPinGate pinRequired={true} token={token} chapterName={chapter.name}>{null}</PublicPinGate>;
  }

  const aliasDecision = await resolvePublicProfileChapterAlias(chapter.id, prisma);
  if (aliasDecision.kind === "CANONICAL_REDIRECT") {
    redirect(aliasDecision.canonicalUrl);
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
