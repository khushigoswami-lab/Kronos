import { Suspense } from "react";
import { cookies } from "next/headers";
import { canAccessPublicChapter } from "@/lib/public-pin";
import { notFound, redirect } from "next/navigation";
import Link from "next/link";
import { resolveChapterByToken } from "@/lib/public-token";
import { prisma } from "@/lib/prisma";
import { LiveImprovementDashboard } from "@/components/members/LiveImprovementDashboard";
import { ScorecardPeriodControls } from "@/components/scorecard/ScorecardPeriodControls";
import {
  buildRollingTrafficPeriodEntries,
  resolveRollingTrafficPeriod,
} from "@/lib/utils/period-utils";
import { getCurrentPeriodMonth } from "@/lib/utils/current-period";
import { ArrowLeft } from "lucide-react";
import { ensureProjectedScores } from "@/lib/scoring/projected-calculator";
import { PublicScoreboardDisclaimer } from "@/components/public/PublicScoreboardDisclaimer";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ token: string; memberId: string }>;
}) {
  const { token, memberId } = await params;
  const chapter = await resolveChapterByToken(token);
  if (!chapter) return { title: "Member Scorecard", robots: "noindex, nofollow" };
  if (!canAccessPublicChapter(await cookies(), chapter)) return { title: "Member Scorecard", robots: "noindex, nofollow" };
  const member = await prisma.member.findFirst({
    where: { id: memberId, chapterId: chapter.id },
    select: { firstName: true, lastName: true },
  });
  const name = member ? `${member.firstName} ${member.lastName}`.trim() : "Member";
  const cleanChapterName = chapter.name.replace(/^BNI\s+/i, "").trim();
  return {
    title: `${name} - Scorecard | ${cleanChapterName} - TechnoDoc Solutions`,
    description: `Official Traffic Lights scorecard and performance metrics for ${name} at ${cleanChapterName} powered by TechnoDoc Solutions.`,
    robots: "noindex, nofollow",
  };
}

const STATUS_STYLES: Record<string, { bg: string; text: string; label: string; glow: string }> = {
  GREEN: { bg: "bg-traffic-green/15", text: "text-traffic-green", label: "Green", glow: "shadow-traffic-green/10" },
  AMBER: { bg: "bg-traffic-orange/15", text: "text-traffic-orange", label: "Amber", glow: "shadow-traffic-orange/10" },
  RED: { bg: "bg-traffic-red/15", text: "text-traffic-red", label: "Red", glow: "shadow-traffic-red/10" },
  GREY: { bg: "bg-traffic-grey/15", text: "text-traffic-grey", label: "Grey", glow: "shadow-traffic-grey/10" },
};

export default async function PublicMemberScorePage({
  params,
  searchParams,
}: {
  params: Promise<{ token: string; memberId: string }>;
  searchParams: Promise<{ period?: string }>;
}) {
  const { token, memberId } = await params;
  const { period: requestedPeriod } = await searchParams;
  const chapter = await resolveChapterByToken(token);
  if (!chapter) notFound();
  if (!canAccessPublicChapter(await cookies(), chapter)) return null;
  // Old opaque-token URLs get redirected to the friendly slug URL so the
  // address bar matches what's shared going forward. Bookmarks keep working.
  if (chapter.matchedBy === "token") {
    redirect(
      `/public/${chapter.slug}/${memberId}${
        requestedPeriod ? `?period=${encodeURIComponent(requestedPeriod)}` : ""
      }`,
    );
  }

  const cleanChapterName = chapter.name.replace(/^BNI\s+/i, "").trim();

  const member = await prisma.member.findFirst({
    where: { id: memberId, chapterId: chapter.id },
    select: { id: true, firstName: true, lastName: true },
  });
  if (!member) notFound();

  // Resolve against the chapter meeting clock; imported score recency never
  // changes the selected traffic window.
  const currentPeriod = getCurrentPeriodMonth(
    new Date(),
    chapter.meetingDay,
    chapter.timezone,
    chapter.slipCutoffTimeOfDay,
  );

  const resolvedPeriod = resolveRollingTrafficPeriod(requestedPeriod, currentPeriod);
  const selectedPeriod = resolvedPeriod.endMonth;
  const isProjected = resolvedPeriod.kind === "future";

  if (isProjected) {
    await ensureProjectedScores(chapter.id, currentPeriod);
  }

  const monthlyScore = await prisma.monthlyScore.findFirst({
    where: { chapterId: chapter.id, memberId: member.id, month: selectedPeriod },
  });
  const displayedScore = monthlyScore;
  const memberName = `${member.firstName} ${member.lastName}`.trim();

  // Build the 3-entry rolling traffic dropdown anchored at the In progress period.
  const initialTenureEntries = buildRollingTrafficPeriodEntries(currentPeriod);
  const pastEntry = initialTenureEntries.find((e) => e.kind === "past");
  const pastEnd = pastEntry ? pastEntry.endMonth : currentPeriod;
  const pastScoreExists = await prisma.monthlyScore.findFirst({
    where: { memberId: member.id, month: pastEnd },
    select: { id: true },
  });
  const periodEntries = buildRollingTrafficPeriodEntries(currentPeriod, {
    pastDisabled: !pastScoreExists,
  });

  const effectiveSelected = selectedPeriod;

  if (!displayedScore) {
    return (
      <div className="px-4 py-6 sm:px-6">
        <Link
          href={`/public/${token}${requestedPeriod ? `?period=${encodeURIComponent(requestedPeriod)}` : ""}`}
          className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground transition-colors mb-6"
        >
          <ArrowLeft className="h-4 w-4" />
          Back
        </Link>
        <h1 className="text-2xl font-bold text-foreground">{memberName}</h1>
        {resolvedPeriod.wasReset && (
          <p role="status" className="text-xs text-status-info-text mt-2">
            The requested period is no longer available. Showing the current In progress period.
          </p>
        )}
        <p className="text-muted-foreground mt-2">
          No score is available for this selected traffic period.
        </p>
      </div>
    );
  }

  const config = STATUS_STYLES[displayedScore.colorStatus] ?? STATUS_STYLES.GREY;
  const enrichedScore = {
    ...displayedScore,
    tyfcbValue: Number(displayedScore.tyfcbRatio),
    membershipFee: chapter.membershipFee ? Number(chapter.membershipFee) : 0,
    currency: chapter.currency ?? "GBP",
  };

  return (
    <div className="px-4 py-6 sm:px-6 lg:px-8">
      {/* Navigation */}
      <div className="flex items-center justify-between gap-2">
        <Link
          href={`/public/${token}${requestedPeriod ? `?period=${encodeURIComponent(requestedPeriod)}` : ""}`}
          className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-medium text-muted-foreground hover:text-foreground transition-colors group"
        >
          <ArrowLeft className="h-4 w-4 group-hover:-translate-x-0.5 transition-transform" />
          <span>Back to {cleanChapterName} Scoreboard</span>
        </Link>
        <span className="text-[11px] font-semibold text-muted-foreground/80 bg-muted/60 px-2.5 py-0.5 rounded-full border border-border/60">
          Member Scorecard
        </span>
      </div>

      <div className="mt-4 mb-4 rounded-xl border border-border/80 bg-card p-3 shadow-2xs">
        <PublicScoreboardDisclaimer isProjected={isProjected} />
      </div>

      {/* Member Header */}
      <div className="mb-4 flex items-center gap-4 lg:gap-6">
        {/* Score circle */}
        <div className="relative w-16 h-16 lg:w-20 lg:h-20 shrink-0">
          <svg className="w-16 h-16 lg:w-20 lg:h-20 -rotate-90" viewBox="0 0 40 40">
            <circle cx="20" cy="20" r="17" fill="none" stroke="currentColor" strokeWidth="2.5" className="text-muted" />
            <circle
              cx="20" cy="20" r="17" fill="none" strokeWidth="2.5"
              strokeDasharray={`${(displayedScore.totalScore / 100) * 2 * Math.PI * 17} ${2 * Math.PI * 17}`}
              strokeLinecap="round"
              className={config.text}
              stroke="currentColor"
            />
          </svg>
          <span className="absolute inset-0 flex items-center justify-center text-lg lg:text-xl font-bold text-foreground">
            {displayedScore.totalScore}
          </span>
        </div>

        <div>
          <h1 className="text-xl sm:text-2xl lg:text-3xl font-bold text-foreground tracking-tight">
            {memberName}
          </h1>
          <span className={`inline-flex items-center gap-1.5 mt-1 px-2.5 py-0.5 rounded-full text-xs lg:text-sm font-medium ${config.bg} ${config.text}`}>
            {config.label}
          </span>
        </div>
      </div>

      {/* R15 MR-D — period browser + in-progress badge + transition banner */}
      {/* Suspense required: ScorecardPeriodControls uses useSearchParams() */}
      <div className="mb-4">
        <Suspense fallback={null}>
          <div className="space-y-2">
            {resolvedPeriod.wasReset && (
              <p role="status" className="text-xs text-status-info-text">
                The requested period is no longer available. Showing the current In progress period.
              </p>
            )}
            <ScorecardPeriodControls
              selectedPeriod={effectiveSelected}
              currentPeriod={currentPeriod}
              entries={periodEntries}
            />
          </div>
        </Suspense>
      </div>

      {/* Score Breakdown */}
      <div className="rounded-2xl bg-card border border-border p-1 lg:p-2">
        <LiveImprovementDashboard monthlyScore={enrichedScore} />
      </div>

    </div>
  );
}
