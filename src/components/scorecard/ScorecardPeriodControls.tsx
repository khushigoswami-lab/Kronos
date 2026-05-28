"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useCallback } from "react";
import { PeriodSelector, type PeriodEntry } from "./PeriodSelector";
import { PeriodTransitionBanner } from "./PeriodTransitionBanner";
import { InProgressBadge } from "./InProgressBadge";
import { usePeriodTransition } from "@/hooks/usePeriodTransition";

interface ScorecardPeriodControlsProps {
  /** End-month of the period currently being displayed (YYYY-MM). */
  selectedPeriod: string;
  /** End-month of the chapter's in-progress current period (YYYY-MM). */
  currentPeriod: string;
  /** 3-entry dropdown options (past / current / future). */
  entries: PeriodEntry[];
  /** Meetings completed so far in the in-progress month (R15 MR-A). Null if not backfilled. */
  meetingsSoFar?: number | null;
  /** Estimated expected meetings in the period (typically 26 for 6mo, but
   *  per-page math may pass a refined value). */
  meetingsExpected?: number;
}

/**
 * R15 MR-D — Client-side wrapper around PeriodSelector + InProgressBadge +
 * PeriodTransitionBanner. Lives in the public scorecard and chapter-admin
 * /traffic-lights pages. Navigates by updating `?period=YYYY-MM` so the
 * server component re-renders with the new selection.
 */
export function ScorecardPeriodControls({
  selectedPeriod,
  currentPeriod,
  entries,
  meetingsSoFar,
  meetingsExpected = 26,
}: ScorecardPeriodControlsProps) {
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

  return (
    <div className="space-y-3">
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
      <div className="flex flex-wrap items-center gap-3">
        <PeriodSelector
          entries={entries}
          value={selectedPeriod}
          onChange={(endMonth) => navigateToPeriod(endMonth)}
        />
        {selectedPeriod === currentPeriod && meetingsSoFar != null && (
          <InProgressBadge
            meetingsSoFar={meetingsSoFar}
            meetingsExpected={meetingsExpected}
          />
        )}
      </div>
    </div>
  );
}

export default ScorecardPeriodControls;
