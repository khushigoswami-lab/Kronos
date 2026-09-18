import { Suspense } from "react";
import { notFound, redirect } from "next/navigation";
import Link from "next/link";
import { resolveChapterByToken } from "@/lib/public-token";
import { prisma } from "@/lib/prisma";
import { LiveImprovementDashboard } from "@/components/members/LiveImprovementDashboard";
import { ScorecardPeriodControls } from "@/components/scorecard/ScorecardPeriodControls";
import { buildPeriodEntries } from "@/lib/utils/period-utils";
import { getCurrentPeriodMonth } from "@/lib/utils/current-period";
import { ArrowLeft } from "lucide-react";
import { cookies } from "next/headers";
import { PublicPinPrompt } from "@/components/public/PublicPinPrompt";
import { ensureProjectedScores } from "@/lib/scoring/projected-calculator";

export const metadata = { robots: "noindex, nofollow" };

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
  // Old opaque-token URLs get redirected to the friendly slug URL so the
  // address bar matches what's shared going forward. Bookmarks keep working.
  if (chapter.matchedBy === "token") {
    redirect(`/public/${chapter.slug}/${memberId}`);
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

  const member = await prisma.member.findFirst({
    where: { id: memberId, chapterId: chapter.id },
    select: { id: true, firstName: true, lastName: true },
  });
  if (!member) notFound();

  // R15 MR-D — compute the chapter's "current period" (meeting-day-aware), then
  // resolve the period to display: explicit ?period query wins; otherwise
  // default to the in-progress current period; otherwise fall back to the
  // latest existing MonthlyScore for the member.
  const currentPeriod = getCurrentPeriodMonth(
    new Date(),
    chapter.meetingDay,
    chapter.timezone,
    chapter.slipCutoffTimeOfDay,
  );

  const selectedPeriod = requestedPeriod ?? currentPeriod;
  const isProjected = selectedPeriod > currentPeriod;

  if (isProjected) {
    await ensureProjectedScores(chapter.id, currentPeriod);
  }

  const monthlyScore = await prisma.monthlyScore.findFirst({
    where: { memberId: member.id, month: selectedPeriod },
  });

  // Fallback: if explicit period requested but no score for it, OR no current
  // period score exists yet, fall back to the latest available.
  const fallbackScore = monthlyScore
    ? null
    : await prisma.monthlyScore.findFirst({
        where: { memberId: member.id },
        orderBy: { month: "desc" },
      });

  const displayedScore = monthlyScore ?? fallbackScore;
  const memberName = `${member.firstName} ${member.lastName}`.trim();

  // Build the 3-entry period dropdown anchored at the in-progress period.
  // Past is greyed out if no MonthlyScore exists for it (newer chapters).
  const pastEnd = (() => {
    const [y, m] = currentPeriod.split("-").map(Number);
    const d = new Date(Date.UTC(y, m - 2, 1));
    return `${d.getUTCFullYear()}-${(d.getUTCMonth() + 1).toString().padStart(2, "0")}`;
  })();
  const pastScoreExists = await prisma.monthlyScore.findFirst({
    where: { memberId: member.id, month: pastEnd },
    select: { id: true },
  });
  const periodEntries = buildPeriodEntries(currentPeriod, {
    pastDisabled: !pastScoreExists,
  });

  // Selected period might be the fallback if requested doesn't exist —
  // align the selector to the actually-displayed value.
  const effectiveSelected = displayedScore?.month ?? selectedPeriod;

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
        <p className="text-muted-foreground mt-2">No scores available yet.</p>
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
    <div className="w-full max-w-7xl mx-auto py-2 sm:py-4">
      {/* Navigation */}
      <Link
        href={`/public/${token}${requestedPeriod ? `?period=${encodeURIComponent(requestedPeriod)}` : ""}`}
        className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground transition-colors"
      >
        <ArrowLeft className="h-4 w-4" />
        Back
      </Link>

      {/* Member Header */}
      <div className="mt-5 mb-4 flex items-center gap-4 lg:gap-6">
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
          <ScorecardPeriodControls
            selectedPeriod={effectiveSelected}
            currentPeriod={currentPeriod}
            entries={periodEntries}
          />
        </Suspense>
      </div>

      {/* Score Breakdown */}
      <div className="rounded-2xl bg-card border border-border p-1 lg:p-2">
        <LiveImprovementDashboard monthlyScore={enrichedScore} />
      </div>

      {/* Footer */}
      <div className="mt-8 flex flex-col items-center gap-2">
        <p className="text-[10px] uppercase tracking-wider text-muted-foreground font-medium">Powered by Technodoc Solutions</p>
        <a href="https://technodoc.in" target="_blank" rel="noopener noreferrer">
          <img
            src="/images/TechnoDoc-Logo.png"
            alt="Technodoc Solutions"
            className="h-16 bg-white rounded-lg p-1 opacity-70 hover:opacity-100 transition-opacity"
          />
        </a>
      </div>
    </div>
  );
}
