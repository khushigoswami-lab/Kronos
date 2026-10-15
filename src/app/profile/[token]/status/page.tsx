import { cookies } from "next/headers";
import { canAccessPublicChapter } from "@/lib/public-pin";
import { PublicPinGate } from "@/components/public/PublicPinGate";
import { notFound, redirect } from "next/navigation";
import { resolveChapterByToken } from "@/lib/public-token";
import { prisma } from "@/lib/prisma";
import { ProfileStatusClient, MemberStatusItem } from "./ProfileStatusClient";

// This tracker is scoped to the current profile-update campaign, which
// started 2026-07-08. Older ProfileSubmission rows predate it and shouldn't
// count toward "completed" — confirmed with the user 2026-07-27, after the
// completion count included submissions from before this date.
const CAMPAIGN_START_DATE = new Date("2026-07-08T00:00:00Z");

export default async function ProfileStatusPage({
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

  if (chapter.matchedBy === "token") {
    redirect(`/profile/${chapter.slug}/status`);
  }

  const members = await prisma.member.findMany({
    where: { chapterId: chapter.id, status: "ACTIVE" },
    select: {
      id: true,
      firstName: true,
      lastName: true,
      company: true,
      category: true,
      profile: { select: { id: true, updatedAt: true } },
      profileSubmissions: {
        where: { submittedAt: { gte: CAMPAIGN_START_DATE } },
        select: { id: true, status: true, submittedAt: true },
        orderBy: { submittedAt: "desc" },
        take: 1,
      },
    },
    orderBy: [{ firstName: "asc" }, { lastName: "asc" }],
  });

  const memberStatusList: MemberStatusItem[] = members.map((m) => {
    const latestSubmission = m.profileSubmissions[0];
    // Completion means the member has submitted THIS campaign's form (a
    // ProfileSubmission on/after CAMPAIGN_START_DATE, already filtered in
    // the query above) — NOT merely having a MemberProfile row (can predate
    // this tracker entirely) or an older submission from before the
    // campaign started.
    const isCompleted = m.profileSubmissions.length > 0;
    const lastUpdated = latestSubmission?.submittedAt ?? m.profile?.updatedAt ?? null;

    return {
      id: m.id,
      name: `${m.firstName} ${m.lastName}`,
      company: m.company,
      category: m.category,
      isCompleted,
      status: isCompleted ? "COMPLETED" : "REMAINING",
      submissionStatus: latestSubmission ? latestSubmission.status : null,
      lastUpdated: lastUpdated ? lastUpdated.toISOString() : null,
    };
  });

  return (
    <ProfileStatusClient
      chapterName={chapter.name}
      token={chapter.slug}
      members={memberStatusList}
    />
  );
}
