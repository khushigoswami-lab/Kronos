"use client";

import { Info, X } from "lucide-react";
import { formatPeriodRange } from "./PeriodSelector";
import { cn } from "@/lib/utils";

interface PeriodTransitionBannerProps {
  previousPeriod: string;
  currentPeriod: string;
  onViewPast: () => void;
  onDismiss: () => void;
  className?: string;
}

/**
 * R15 MR-D — Dismissable info banner shown on first visit after the chapter's
 * scoring period rolls over to a new month. Explains why a previously-Green
 * member might now read Red ("we're now looking at the next 6-month window;
 * it starts at zero").
 *
 * Visual: info blue (NOT warning amber/red). ARIA `role="status"`.
 */
export function PeriodTransitionBanner({
  previousPeriod,
  currentPeriod,
  onViewPast,
  onDismiss,
  className,
}: PeriodTransitionBannerProps) {
  return (
    <div
      role="status"
      data-testid="period-transition-banner"
      className={cn(
        "relative w-full rounded-lg border border-status-info/20 bg-status-info/10 px-4 py-3 text-sm text-status-info-text shadow-sm",
        "flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between sm:gap-4",
        className,
      )}
    >
      <div className="flex items-start gap-2 sm:items-center">
        <Info className="h-4 w-4 flex-shrink-0 mt-0.5 sm:mt-0" aria-hidden="true" />
        <p className="leading-snug">
          <span className="font-semibold">Scoring period rolled over.</span>{" "}
          <span className="text-status-info-text/90">
            {formatPeriodRange(previousPeriod)} is complete; now viewing{" "}
            {formatPeriodRange(currentPeriod)} (a fresh 6-month window).
          </span>
        </p>
      </div>
      <div className="flex items-center gap-2 self-end sm:self-auto">
        <button
          type="button"
          onClick={onViewPast}
          data-testid="period-transition-view-past"
          className="rounded-md border border-status-info-text/30 px-3 py-1 text-xs font-medium text-status-info-text hover:bg-status-info/20 transition-colors"
        >
          View {formatPeriodRange(previousPeriod).split(" – ")[1]} results
        </button>
        <button
          type="button"
          onClick={onDismiss}
          data-testid="period-transition-dismiss"
          aria-label="Dismiss period rollover notice"
          className="rounded-md p-1 text-status-info-text hover:bg-status-info/20 transition-colors"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}

export default PeriodTransitionBanner;
