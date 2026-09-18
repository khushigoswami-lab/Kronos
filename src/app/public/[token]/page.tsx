import { Suspense } from "react";
import { notFound, redirect } from "next/navigation";
import { resolveChapterByToken } from "@/lib/public-token";
import { prisma } from "@/lib/prisma";
import { getCurrentPeriodMonth } from "@/lib/utils/current-period";
import { addMonths, buildPeriodEntries, formatPeriodRange } from "@/lib/utils/period-utils";
import { PublicScoreBoard } from "./PublicScoreBoard";
import { PublicScoreboardControls } from "@/components/scorecard/PublicScoreboardControls";
import { cookies } from "next/headers";
import { PublicPinPrompt } from "@/components/public/PublicPinPrompt";
import { ensureProjectedScores } from "@/lib/scoring/projected-calculator";

export const metadata = { robots: "noindex, nofollow" };

export default async function PublicScoreBoardPage({
  params,
  searchParams,
}: {
  params: Promise<{ token: string }>;
  searchParams: Promise<{ period?: string }>;
}) {
  const { token } = await params;
  const { period: requestedPeriod } = await searchParams;
  const chapter = await resolveChapterByToken(token);
  if (!chapter) notFound();
  // Old opaque-token URLs get redirected to the friendly slug URL so the
  // address bar matches what's shared going forward. Bookmarks keep working.
  if (chapter.matchedBy === "token") {
    redirect(`/public/${chapter.slug}`);
  }

  const cookieStore = await cookies();
  const settings = chapter.settings as Record<string, any>;
  const publicPin = settings?.publicPin;
  if (publicPin) {
    const hasAccess = cookieStore.get(`public_pin_auth_${chapter.id}`)?.value === "true";
    if (!hasAccess) {
      return <PublicPinPrompt token={token} chapterName={chapter.name} />;
    }
  }

  // Meeting-day-aware current period (same as member scorecard).
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const currentPeriod = getCurrentPeriodMonth(
    new Date(),
    chapter.meetingDay,
    chapter.timezone,
    (chapter as any).slipCutoffTimeOfDay,
  );

  const selectedPeriod = requestedPeriod ?? currentPeriod;
  const isProjected = selectedPeriod > currentPeriod;

  const anyScore = await prisma.monthlyScore.findFirst({
    where: { chapterId: chapter.id },
    select: { id: true },
  });

  if (!anyScore) {
    return (
      <div className="text-center py-12">
        <h1 className="text-2xl font-bold mb-2">{chapter.name}</h1>
        <p className="text-muted-foreground">No scores available yet.</p>
      </div>
    );
  }

  // If projected period is selected, ensure projected scores are computed and fresh
  if (isProjected) {
    await ensureProjectedScores(chapter.id, currentPeriod);
  }

  // Past period disabled in the dropdown if no scores exist for it (newer chapters).
  const pastEnd = addMonths(currentPeriod, -1);
  const pastScoreExists = await prisma.monthlyScore.findFirst({
    where: { chapterId: chapter.id, month: pastEnd },
    select: { id: true },
  });
  const periodEntries = buildPeriodEntries(currentPeriod, {
    pastDisabled: !pastScoreExists,
  });

  // Trend arrows: if projected, compare against current in-progress period; otherwise latest prior month.
  const compareMonth = isProjected
    ? currentPeriod
    : (
        await prisma.monthlyScore.findFirst({
          where: { chapterId: chapter.id, month: { lt: selectedPeriod } },
          orderBy: { month: "desc" },
          select: { month: true },
        })
      )?.month;

  let previousScoreMap: Record<string, number> = {};
  if (compareMonth) {
    const prevScores = await prisma.monthlyScore.findMany({
      where: { chapterId: chapter.id, month: compareMonth },
      select: { memberId: true, totalScore: true },
    });
    previousScoreMap = Object.fromEntries(
      prevScores.map((s) => [s.memberId, s.totalScore])
    );
  }

  const scores = await prisma.monthlyScore.findMany({
    where: {
      chapterId: chapter.id,
      month: selectedPeriod,
      member: { status: "ACTIVE" },
    },
    include: {
      member: { select: { id: true, firstName: true, lastName: true } },
    },
    orderBy: { totalScore: "desc" },
  });

  const members = scores.map((score, index) => ({
    rank: index + 1,
    memberId: score.member.id,
    name: `${score.member.firstName} ${score.member.lastName}`.trim(),
    totalScore: score.totalScore,
    colorStatus: score.colorStatus,
    previousScore: previousScoreMap[score.member.id] ?? null,
  }));

  return (
    <PublicScoreBoard
      chapterName={chapter.name}
      periodLabel={formatPeriodRange(selectedPeriod)}
      members={members}
      token={token}
      isProjected={isProjected}
      selectedPeriod={selectedPeriod}
      periodControls={
        <Suspense fallback={null}>
          <PublicScoreboardControls
            selectedPeriod={selectedPeriod}
            currentPeriod={currentPeriod}
            entries={periodEntries}
            hideBadges={true}
          />
        </Suspense>
      }
    />
  );
}
