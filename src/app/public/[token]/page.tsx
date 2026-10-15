import { Suspense } from "react";
import { cookies } from "next/headers";
import { canAccessPublicChapter } from "@/lib/public-pin";
import { notFound, redirect } from "next/navigation";
import { resolveChapterByToken } from "@/lib/public-token";
import { prisma } from "@/lib/prisma";
import { getCurrentPeriodMonth } from "@/lib/utils/current-period";
import {
  buildRollingTrafficPeriodEntries,
  formatPeriodRange,
  resolveRollingTrafficPeriod,
} from "@/lib/utils/period-utils";
import { PublicScoreBoard } from "./PublicScoreBoard";
import { PublicScoreboardControls } from "@/components/scorecard/PublicScoreboardControls";
import { ensureProjectedScores } from "@/lib/scoring/projected-calculator";
import { resolveChapterPublicLogoUrl } from "@/lib/chapter-public-logo";
import { ChapterPublicLogo } from "@/components/public/ChapterPublicLogo";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const chapter = await resolveChapterByToken(token);
  if (!chapter) return { title: "Chapter Scoreboard", robots: "noindex, nofollow" };
  const cleanChapterName = chapter.name.replace(/^BNI\s+/i, "").trim();
  return {
    title: `${cleanChapterName} | Traffic Lights Scoreboard - TechnoDoc Solutions`,
    description: `Official Traffic Lights scorecard and performance rankings for ${cleanChapterName} powered by TechnoDoc Solutions.`,
    robots: "noindex, nofollow",
  };
}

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
  if (!canAccessPublicChapter(await cookies(), chapter)) return null;
  // Old opaque-token URLs get redirected to the friendly slug URL so the
  // address bar matches what's shared going forward. Bookmarks keep working.
  if (chapter.matchedBy === "token") {
    redirect(
      `/public/${chapter.slug}${
        requestedPeriod ? `?period=${encodeURIComponent(requestedPeriod)}` : ""
      }`,
    );
  }

  const cleanChapterName = chapter.name.replace(/^BNI\s+/i, "").trim();

  // Meeting-day-aware current period (same as member scorecard).
  const currentPeriod = getCurrentPeriodMonth(
    new Date(),
    chapter.meetingDay,
    chapter.timezone,
    chapter.slipCutoffTimeOfDay,
  );

  const resolvedPeriod = resolveRollingTrafficPeriod(requestedPeriod, currentPeriod);
  const selectedPeriod = resolvedPeriod.endMonth;
  const isProjected = resolvedPeriod.kind === "future";

  const anyScore = await prisma.monthlyScore.findFirst({
    where: { chapterId: chapter.id },
    select: { id: true },
  });

  const chapterLogoUrl = await resolveChapterPublicLogoUrl({
    id: chapter.id,
    slug: chapter.slug,
    isReferenceChapter: chapter.isReferenceChapter,
  });

  if (!anyScore) {
    return (
      <div className="flex flex-col items-center justify-center py-16 px-4 text-center">
        <div className="max-w-md w-full p-8 rounded-2xl bg-card border border-border/80 shadow-xs flex flex-col items-center gap-3">
          <ChapterPublicLogo
            chapterName={chapter.name}
            logoUrl={chapterLogoUrl}
            className="h-14 w-auto max-w-[160px] object-contain bg-white rounded-lg p-1 shadow-2xs border border-border/50 mb-2"
          />
          <h1 className="text-xl sm:text-2xl font-bold text-foreground tracking-tight">{cleanChapterName}</h1>
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-muted text-muted-foreground text-xs font-semibold uppercase tracking-wider">
            Official Chapter Scoreboard
          </div>
          <p className="text-sm text-muted-foreground mt-2">
            No published scores are available yet for this chapter. Monthly rankings and traffic lights will appear once score data is imported.
          </p>
        </div>
      </div>
    );
  }

  // If projected period is selected, ensure projected scores are computed and fresh
  if (isProjected) {
    await ensureProjectedScores(chapter.id, currentPeriod);
  }

  // Past traffic window is disabled in the dropdown if no scores exist for it.
  const initialTenureEntries = buildRollingTrafficPeriodEntries(currentPeriod);
  const pastEntry = initialTenureEntries.find((e) => e.kind === "past");
  const pastEnd = pastEntry ? pastEntry.endMonth : currentPeriod;
  const pastScoreExists = await prisma.monthlyScore.findFirst({
    where: { chapterId: chapter.id, month: pastEnd },
    select: { id: true },
  });
  const periodEntries = buildRollingTrafficPeriodEntries(currentPeriod, {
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

  const activeEntry = periodEntries.find((e) => e.endMonth === selectedPeriod);
  const periodLabel = activeEntry?.label ?? formatPeriodRange(selectedPeriod);

  return (
    <PublicScoreBoard
      chapterName={chapter.name}
      periodLabel={periodLabel}
      members={members}
      token={token}
      isProjected={isProjected}
      selectedPeriod={selectedPeriod}
      periodControls={
        <Suspense fallback={null}>
          <div className="space-y-1.5">
            {resolvedPeriod.wasReset && (
              <p role="status" className="text-xs text-status-info-text">
                The requested period is no longer available. Showing the current In progress period.
              </p>
            )}
            <PublicScoreboardControls
              selectedPeriod={selectedPeriod}
              currentPeriod={currentPeriod}
              entries={periodEntries}
              hideBadges={true}
              className="space-y-1.5"
            />
          </div>
        </Suspense>
      }
    />
  );
}
