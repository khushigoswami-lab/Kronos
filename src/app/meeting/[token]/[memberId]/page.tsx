import { cookies } from "next/headers";
import { canAccessPublicChapter } from "@/lib/public-pin";
import { PublicPinGate } from "@/components/public/PublicPinGate";
import { notFound, redirect } from "next/navigation";
import { resolveChapterByToken } from "@/lib/public-token";
import { prisma } from "@/lib/prisma";
import { parseCalendarDate } from "@/lib/dates/calendar-date";
import { getNextMeetingDate, parseMeetingDate } from "@/lib/meeting-registration/next-meeting-date";
import { MeetingRsvpForm } from "./MeetingRsvpForm";
import type { MeetingRegistrationResponse } from "@/hooks/useMeetingRegistration";

export default async function MeetingRsvpPage({
  params,
  searchParams,
}: {
  params: Promise<{ token: string; memberId: string }>;
  searchParams: Promise<{ date?: string }>;
}) {
  const { token, memberId } = await params;
  const { date: requestedDate } = await searchParams;

  const chapter = await resolveChapterByToken(token);
  if (!chapter) notFound();
  if (!canAccessPublicChapter(await cookies(), chapter)) {
    return <PublicPinGate pinRequired={true} token={token} chapterName={chapter.name}>{null}</PublicPinGate>;
  }

  if (chapter.matchedBy === "token") {
    const qs = requestedDate ? `?date=${requestedDate}` : "";
    redirect(`/meeting/${chapter.slug}/${memberId}${qs}`);
  }

  const meetingDate =
    requestedDate && parseCalendarDate(requestedDate)
      ? requestedDate
      : getNextMeetingDate(chapter.meetingDay);

  const member = await prisma.member.findFirst({
    where: { id: memberId, chapterId: chapter.id, status: "ACTIVE" },
    select: { id: true, firstName: true, lastName: true, company: true },
  });
  if (!member) notFound();

  const registration = await prisma.meetingRegistration.findUnique({
    where: {
      memberId_meetingDate: {
        memberId,
        meetingDate: parseMeetingDate(meetingDate),
      },
    },
    select: { response: true },
  });

  const meetingDateLabel = parseMeetingDate(meetingDate).toLocaleDateString(
    "en-IN",
    { weekday: "long", year: "numeric", month: "long", day: "numeric", timeZone: "UTC" },
  );

  return (
    <MeetingRsvpForm
      token={chapter.slug}
      memberId={member.id}
      memberName={`${member.firstName} ${member.lastName}`.trim()}
      company={member.company}
      chapterName={chapter.name}
      meetingDate={meetingDate}
      meetingDateLabel={meetingDateLabel}
      initialResponse={(registration?.response as MeetingRegistrationResponse) ?? null}
    />
  );
}
