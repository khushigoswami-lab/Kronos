import { cookies } from "next/headers";
import { canAccessPublicChapter } from "@/lib/public-pin";
import { PublicPinGate } from "@/components/public/PublicPinGate";
import { notFound, redirect } from "next/navigation";
import { resolveChapterByToken } from "@/lib/public-token";
import { resolveChapterProfileLogoUrl } from "@/lib/chapter-public-logo";
import { prisma } from "@/lib/prisma";
import { getProfileOtpPolicy } from "@/lib/profile-otp-policy";
import { createProfileConsolidationRepository } from "@/lib/profile-consolidation";
import { resolvePublicProfileAliasRoute } from "@/lib/profile-consolidation-route-adapter";
import { resolvePublicProfileChapterAlias } from "@/lib/profile-chapter-alias";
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
  if (!canAccessPublicChapter(await cookies(), chapter)) {
    return <PublicPinGate pinRequired={true} token={token} chapterName={chapter.name}>{null}</PublicPinGate>;
  }

  // Resolve an immutable source-to-canonical link before the source member's
  // status check. A source chapter can later be archived, but only the exact
  // Chapter + Member + MemberProfile endpoint triple may redirect.
  const sourceProfile = await prisma.memberProfile.findFirst({
    where: { memberId },
    select: { id: true },
  });
  if (sourceProfile) {
    const alias = await resolvePublicProfileAliasRoute({
      sourceChapterId: chapter.id,
      sourceMemberId: memberId,
      sourceProfileId: sourceProfile.id,
    }, createProfileConsolidationRepository(prisma));
    if (alias.kind === "CANONICAL_REDIRECT") redirect(alias.canonicalUrl);
  }

  if (chapter.status !== "ACTIVE") {
    // An unmatched retained record has no member-level identity authority.
    // Only the separately verified chapter alias may send it to the picker.
    const chapterAlias = await resolvePublicProfileChapterAlias(chapter.id, prisma);
    if (chapterAlias.kind === "CANONICAL_REDIRECT") redirect(chapterAlias.canonicalUrl);
    notFound();
  }

  if (chapter.matchedBy === "token") {
    redirect(`/profile/${chapter.slug}/${memberId}`);
  }

  // Verify the member exists in this chapter
  const member = await prisma.member.findFirst({
    where: { id: memberId, chapterId: chapter.id, status: "ACTIVE" },
    select: { id: true },
  });
  if (!member) notFound();

  const chapterLogoUrl = await resolveChapterProfileLogoUrl({
    id: chapter.id,
    slug: chapter.slug,
    isReferenceChapter: chapter.isReferenceChapter,
  });

  const displayChapterName = chapter.isReferenceChapter
    ? "Kronos"
    : chapter.name.replace(/^Test_/i, "");

  return (
    <>
      <GooglePlacesScript />
      <ProfileForm
        token={token}
        chapterName={displayChapterName}
        preSelectedMemberId={memberId}
        chapterLogoUrl={chapterLogoUrl}
        requireProfileOtp={getProfileOtpPolicy(chapter.settings).required}
      />
    </>
  );
}
