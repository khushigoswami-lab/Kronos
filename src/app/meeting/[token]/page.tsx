import { notFound, redirect } from "next/navigation";
import { resolveChapterByToken } from "@/lib/public-token";
import { prisma } from "@/lib/prisma";
import { getNextMeetingDate } from "@/lib/meeting-registration/next-meeting-date";
import { MeetingMemberSelector } from "./MeetingMemberSelector";

export default async function MeetingTokenPage({
  params,
  searchParams,
}: {
  params: Promise<{ token: string }>;
  searchParams: Promise<{ date?: string }>;
}) {
  const { token } = await params;
  const { date: requestedDate } = await searchParams;

  const chapter = await resolveChapterByToken(token);
  if (!chapter) notFound();

  if (chapter.matchedBy === "token") {
    const qs = requestedDate ? `?date=${requestedDate}` : "";
    redirect(`/meeting/${chapter.slug}${qs}`);
  }

  const meetingDate =
    requestedDate && /^\d{4}-\d{2}-\d{2}$/.test(requestedDate)
      ? requestedDate
      : getNextMeetingDate(chapter.meetingDay);

  const members = await prisma.member.findMany({
    where: { chapterId: chapter.id, status: "ACTIVE" },
    select: { id: true, firstName: true, lastName: true, company: true },
    orderBy: [{ firstName: "asc" }, { lastName: "asc" }],
  });

  const meetingDateLabel = new Date(`${meetingDate}T00:00:00`).toLocaleDateString(
    "en-IN",
    { weekday: "long", year: "numeric", month: "long", day: "numeric" },
  );

  return (
    <MeetingMemberSelector
      chapterName={chapter.name}
      token={chapter.slug}
      meetingDate={meetingDate}
      meetingDateLabel={meetingDateLabel}
      members={members.map((m) => ({
        id: m.id,
        name: `${m.firstName} ${m.lastName}`.trim(),
        company: m.company,
      }))}
    />
  );
}
