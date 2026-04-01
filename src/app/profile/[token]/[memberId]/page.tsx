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

  const members = await prisma.member.findMany({
    where: { chapterId: chapter.id, status: "ACTIVE" },
    select: { id: true, firstName: true, lastName: true },
    orderBy: [{ firstName: "asc" }, { lastName: "asc" }],
  });

  // Verify the pre-selected member exists
  const selectedMember = members.find((m) => m.id === memberId);
  if (!selectedMember) notFound();

  return (
    <>
      <GooglePlacesScript />
      <ProfileForm
        token={token}
        chapterName={chapter.name}
        members={members.map((m) => ({
          id: m.id,
          name: `${m.firstName} ${m.lastName}`.trim(),
        }))}
        preSelectedMemberId={memberId}
      />
    </>
  );
}
