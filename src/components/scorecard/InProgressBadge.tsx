"use client";

import { cn } from "@/lib/utils";

interface InProgressBadgeProps {
  /** Meetings completed so far in the period (R15 MR-A meetingsInPeriod).
   *  Omit on chapter-level views where per-member counts don't apply. */
  meetingsSoFar?: number | null;
  /** Estimated total meetings expected in the period (e.g. ~4-5 per month, or
   *  the chapter's typical 26 over 6 months). Omit for simple mode. */
  meetingsExpected?: number;
  className?: string;
  /** Optional id for tests / aria-controls. */
  id?: string;
}

/**
 * R15 MR-D — Subtle informational badge shown above the score breakdown when
 * the displayed month is the in-progress current period (the period of the
 * chapter's next upcoming meeting). Communicates "data is still arriving"
 * without alarming members about a low score.
 *
 * Visual: blue/info pill, NOT amber/warning. ARIA `role="status"` so screen
 * readers announce the value.
 */
export function InProgressBadge({
  meetingsSoFar,
  meetingsExpected,
  className,
  id,
}: InProgressBadgeProps) {
  return (
    <div
      role="status"
      data-testid="in-progress-badge"
      id={id}
      className={cn(
        "inline-flex items-center gap-2 rounded-full bg-status-info px-3 py-1 text-xs sm:text-sm text-status-info-text shadow-sm",
        className,
      )}
    >
      <span
        aria-hidden="true"
        className="inline-block h-2 w-2 rounded-full bg-status-info-text animate-pulse"
      />
      <span className="font-medium">
        In progress
      </span>
      {meetingsSoFar != null && meetingsExpected != null && (
        <span className="text-status-info-text/80">
          · {meetingsSoFar} of ~{meetingsExpected} meetings so far
        </span>
      )}
    </div>
  );
}

export default InProgressBadge;
