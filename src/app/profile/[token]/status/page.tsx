import { notFound, redirect } from "next/navigation";
import { resolveChapterByToken } from "@/lib/public-token";
import { prisma } from "@/lib/prisma";
import { ProfileStatusClient, MemberStatusItem } from "./ProfileStatusClient";

export default async function ProfileStatusPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;

  const chapter = await resolveChapterByToken(token);
  if (!chapter) notFound();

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
        select: { id: true, status: true, submittedAt: true },
        orderBy: { submittedAt: "desc" },
        take: 1,
      },
    },
    orderBy: [{ firstName: "asc" }, { lastName: "asc" }],
  });

  const memberStatusList: MemberStatusItem[] = members.map((m) => {
    const latestSubmission = m.profileSubmissions[0];
    const isCompleted = Boolean(m.profile || m.profileSubmissions.length > 0);
    const lastUpdated = latestSubmission?.submittedAt ?? m.profile?.updatedAt ?? null;

    return {
      id: m.id,
      name: `${m.firstName} ${m.lastName}`,
      company: m.company,
      category: m.category,
      isCompleted,
      status: isCompleted ? "COMPLETED" : "REMAINING",
      submissionStatus: latestSubmission ? latestSubmission.status : m.profile ? "APPROVED" : null,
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
