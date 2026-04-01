import { notFound } from "next/navigation";
import { resolveChapterByToken } from "@/lib/public-token";
import { prisma } from "@/lib/prisma";
import { ProfileForm } from "./[memberId]/ProfileForm";
import { GooglePlacesScript } from "./[memberId]/GooglePlacesScript";

export default async function ProfilePage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const chapter = await resolveChapterByToken(token);
  if (!chapter) notFound();

  const members = await prisma.member.findMany({
    where: { chapterId: chapter.id, status: "ACTIVE" },
    select: { id: true, firstName: true, lastName: true },
    orderBy: [{ firstName: "asc" }, { lastName: "asc" }],
  });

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
      />
    </>
  );
}
