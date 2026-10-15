import { cookies } from "next/headers";
import { canAccessPublicChapter } from "@/lib/public-pin";
import { PublicPinGate } from "@/components/public/PublicPinGate";
import { notFound, redirect } from "next/navigation";
import { resolveChapterByToken } from "@/lib/public-token";
import { resolveChapterPublicLogoUrl } from "@/lib/chapter-public-logo";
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
  if (!canAccessPublicChapter(await cookies(), chapter)) {
    return <PublicPinGate pinRequired={true} token={token} chapterName={chapter.name}>{null}</PublicPinGate>;
  }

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

  const meetingDateParsed = new Date(`${meetingDate}T00:00:00.000Z`);
  const registrations = await prisma.meetingRegistration.findMany({
    where: { chapterId: chapter.id, meetingDate: meetingDateParsed },
    select: { memberId: true, response: true },
  });

  const regMap = new Map(registrations.map((r) => [r.memberId, r.response]));
  const confirmedCount = registrations.filter((r) => r.response === "ATTENDING").length;
  const maybeCount = registrations.filter((r) => r.response === "MAYBE").length;
  const declinedCount = registrations.filter((r) => r.response === "NOT_ATTENDING").length;
  const totalResponses = registrations.length;

  const chapterLogoUrl = await resolveChapterPublicLogoUrl({
    id: chapter.id,
    slug: chapter.slug,
    isReferenceChapter: chapter.isReferenceChapter,
  });

  return (
    <MeetingMemberSelector
      chapterName={chapter.name}
      token={chapter.slug}
      chapterLogoUrl={chapterLogoUrl}
      meetingDate={meetingDate}
      meetingDateLabel={meetingDateLabel}
      summary={{
        totalMembers: members.length,
        totalResponses,
        confirmed: confirmedCount,
        maybe: maybeCount,
        declined: declinedCount,
      }}
      members={members.map((m) => ({
        id: m.id,
        name: `${m.firstName} ${m.lastName}`.trim(),
        company: m.company,
        response: regMap.get(m.id) || null,
      }))}
    />
  );
}
