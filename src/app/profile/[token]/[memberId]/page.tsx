import { notFound } from "next/navigation";
import { resolveChapterByToken } from "@/lib/public-token";
import { prisma } from "@/lib/prisma";
import { ProfileForm } from "./ProfileForm";
import { GooglePlacesScript } from "./GooglePlacesScript";

export default async function ProfileFormPage({
  params,
}: {
  params: Promise<{ token: string; memberId: string }>;
}) {
  const { token, memberId } = await params;
  const chapter = await resolveChapterByToken(token);
  if (!chapter) notFound();

  // Verify the member exists in this chapter
  const member = await prisma.member.findFirst({
    where: { id: memberId, chapterId: chapter.id, status: "ACTIVE" },
    select: { id: true },
  });
  if (!member) notFound();

  return (
    <>
      <GooglePlacesScript />
      <ProfileForm
        token={token}
        chapterName={chapter.name}
        preSelectedMemberId={memberId}
      />
    </>
  );
}
