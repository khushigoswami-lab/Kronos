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
        "inline-flex items-center gap-2 rounded-full bg-muted border border-border/80 px-3 py-1 text-xs sm:text-sm text-muted-foreground shadow-sm",
        className,
      )}
    >
      <span
        aria-hidden="true"
        className="inline-block h-2 w-2 rounded-full bg-muted-foreground/60 animate-pulse"
      />
      <span className="font-semibold text-foreground">
        Projected
      </span>
      <span className="text-[11px] opacity-75 hidden sm:inline">
        (Forecast)
      </span>
    </div>
  );
}

export default ProjectedBadge;
