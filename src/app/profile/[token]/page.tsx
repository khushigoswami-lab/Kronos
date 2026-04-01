import { notFound } from "next/navigation";
import { resolveChapterByToken } from "@/lib/public-token";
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

  return (
    <>
      <GooglePlacesScript />
      <ProfileForm
        token={token}
        chapterName={chapter.name}
      />
    </>
  );
}
