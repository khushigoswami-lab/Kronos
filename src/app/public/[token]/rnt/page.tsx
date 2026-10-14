import { notFound } from "next/navigation";
import { resolveChapterByToken } from "@/lib/public-token";
import { prisma } from "@/lib/prisma";
import { findEffectiveRtLock } from "@/lib/bni-automation/rt-lock";
import { getNextMeetingDate } from "@/lib/meeting-registration/next-meeting-date";
import { computeScheduledLockTime } from "@/lib/rnt-public";
import { PublicRntUploader } from "./PublicRntUploader";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const chapter = await resolveChapterByToken(token);
  if (!chapter) return { title: "R&T Number Swap", robots: "noindex, nofollow" };
  const cleanName = chapter.name.replace(/^BNI\s+/i, "").trim();
  return {
    title: `${cleanName} | R&T Number Swap - TechnoDoc Solutions`,
    description: `Update 1-2-1s, Referrals, and CEUs stat boxes with official locked data for ${cleanName}.`,
    robots: "noindex, nofollow",
  };
}

export default async function PublicRntPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const chapter = await resolveChapterByToken(token);
  if (!chapter) notFound();

  const nextMeetingDate = getNextMeetingDate(chapter.meetingDay);
  const lock = await findEffectiveRtLock(prisma, chapter.id, nextMeetingDate);
  const { formatted } = computeScheduledLockTime(nextMeetingDate, chapter);

  return (
    <div className="py-6 sm:py-10 space-y-6">
      <div className="text-center max-w-xl mx-auto space-y-2">
        <h1 className="text-3xl font-extrabold tracking-tight text-foreground sm:text-4xl">
          Referrals & Testimonials Swap
        </h1>
        <p className="text-muted-foreground text-sm sm:text-base">
          Update the 1-2-1s, Referrals, and CEUs stat numbers in your meeting deck
          while keeping slide themes, timers, and photos intact.
        </p>
      </div>

      <PublicRntUploader
        token={token}
        isLocked={Boolean(lock)}
        meetingDate={nextMeetingDate}
        lockedAtIso={lock?.completedAt?.toISOString() ?? null}
        scheduledLockFormatted={formatted}
        chapterName={chapter.name}
      />
    </div>
  );
}
