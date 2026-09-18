"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useCallback } from "react";
import { PeriodSelector } from "./PeriodSelector";
import type { PeriodEntry } from "@/lib/utils/period-utils";
import { PeriodTransitionBanner } from "./PeriodTransitionBanner";
import { InProgressBadge } from "./InProgressBadge";
import { ProjectedBadge } from "./ProjectedBadge";
import { usePeriodTransition } from "@/hooks/usePeriodTransition";
import { cn } from "@/lib/utils";

interface PublicScoreboardControlsProps {
  selectedPeriod: string;
  currentPeriod: string;
  entries: PeriodEntry[];
  className?: string;
  hideBadges?: boolean;
}

/**
 * R15 gap fill — client wrapper for the chapter public leaderboard
 * (/public/[token]). Same structure as ScorecardPeriodControls but without
 * meetingsSoFar (no per-member count at leaderboard level).
 */
export function PublicScoreboardControls({
  selectedPeriod,
  currentPeriod,
  entries,
  className,
  hideBadges = false,
}: PublicScoreboardControlsProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { previousPeriod, shouldShow, dismiss } = usePeriodTransition(currentPeriod);

  const navigateToPeriod = useCallback(
    (endMonth: string) => {
      const next = new URLSearchParams(searchParams);
      next.set("period", endMonth);
      router.push(`?${next.toString()}`, { scroll: false });
    },
    [router, searchParams],
  );

  const isProjected = selectedPeriod > currentPeriod;

  return (
    <div className={cn("space-y-2", className)}>
      {shouldShow && previousPeriod && (
        <PeriodTransitionBanner
          previousPeriod={previousPeriod}
          currentPeriod={currentPeriod}
          onViewPast={() => {
            dismiss();
            navigateToPeriod(previousPeriod);
          }}
          onDismiss={dismiss}
        />
      )}
      <div className="flex flex-wrap items-center gap-2">
        <PeriodSelector
          entries={entries}
          value={selectedPeriod}
          onChange={(endMonth) => navigateToPeriod(endMonth)}
          className="w-full sm:w-auto min-w-[210px] h-8.5 text-xs font-medium"
        />
        {!hideBadges && (
          <>
            {selectedPeriod === currentPeriod && <InProgressBadge />}
            {isProjected && <ProjectedBadge />}
          </>
        )}
      </div>
    </div>
  );
}

export default PublicScoreboardControls;
