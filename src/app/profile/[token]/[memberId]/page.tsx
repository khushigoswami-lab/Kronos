import { notFound, redirect } from "next/navigation";
import { resolveChapterByToken } from "@/lib/public-token";
import { resolveChapterPublicLogoUrl } from "@/lib/chapter-public-logo";
import { prisma } from "@/lib/prisma";
import { ProfileForm } from "./ProfileForm";
import { GooglePlacesScript } from "./GooglePlacesScript";

export const dynamic = "force-dynamic";


export default async function ProfileFormPage({
  params,
}: {
  params: Promise<{ token: string; memberId: string }>;
}) {
  const { token, memberId } = await params;
  const chapter = await resolveChapterByToken(token);
  if (!chapter) notFound();

  if (chapter.matchedBy === "token") {
    redirect(`/profile/${chapter.slug}/${memberId}`);
  }

  // Verify the member exists in this chapter
  const member = await prisma.member.findFirst({
    where: { id: memberId, chapterId: chapter.id, status: "ACTIVE" },
    select: { id: true },
  });
  if (!member) notFound();

  const chapterLogoUrl = await resolveChapterPublicLogoUrl({
    id: chapter.id,
    slug: token,
    isReferenceChapter: chapter.isReferenceChapter,
  });

  const displayChapterName = chapter.isReferenceChapter
    ? "Kronos"
    : chapter.name.replace(/^Test_/i, "");

  const bypassOtp =
    process.env.BYPASS_PROFILE_OTP === "true" ||
    process.env.NEXT_PUBLIC_BYPASS_PROFILE_OTP === "true";

  return (
    <>
      <GooglePlacesScript />
      <ProfileForm
        token={token}
        chapterName={displayChapterName}
        preSelectedMemberId={memberId}
        chapterLogoUrl={chapterLogoUrl}
        bypassOtpProp={bypassOtp}
      />
    </>
  );
}
