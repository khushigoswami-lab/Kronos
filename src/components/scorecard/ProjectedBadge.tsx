"use client";

import { cn } from "@/lib/utils";

interface ProjectedBadgeProps {
  className?: string;
  id?: string;
}

/**
 * Informational badge shown when the displayed period is the projected future window.
 * Communicates that this is a forward forecast based on current run-rate and full attendance.
 *
 * Visual: amber/warning pill matching PeriodSelector's future pillClass.
 */
export function ProjectedBadge({ className, id }: ProjectedBadgeProps) {
  return (
    <div
      role="status"
      data-testid="projected-badge"
      id={id}
      className={cn(
        "inline-flex items-center gap-2 rounded-full bg-status-warning px-3 py-1 text-xs sm:text-sm text-status-warning-text italic shadow-sm",
        className,
      )}
    >
      <span
        aria-hidden="true"
        className="inline-block h-2 w-2 rounded-full bg-status-warning-text animate-pulse"
      />
      <span className="font-semibold not-italic">
        Projected
      </span>
      <span className="text-[11px] not-italic opacity-85 hidden sm:inline">
        (Pace Forecast)
      </span>
    </div>
  );
}

export default ProjectedBadge;
