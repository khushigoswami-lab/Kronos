"use client";

import { Users, TrendingUp } from "lucide-react";
import { cn } from "@/lib/utils";

interface HeaderStatProps {
  label: string;
  shortLabel: string;
  value: string;
  icon: React.ReactNode;
  isLoading?: boolean;
  className?: string;
}

/** Compact header metric — sits beside the page title instead of a full card. */
export function HeaderStat({
  label,
  shortLabel,
  value,
  icon,
  isLoading,
  className,
}: HeaderStatProps) {
  return (
    <div
      className={cn(
        "inline-flex items-center gap-1.5 sm:gap-2 rounded-lg border border-border bg-card",
        "px-2 py-1.5 sm:px-2.5 shadow-sm ring-1 ring-primary/15 min-w-0",
        className
      )}
      aria-label={`${label}: ${value}`}
    >
      <span
        className="flex h-7 w-7 sm:h-8 sm:w-8 shrink-0 items-center justify-center rounded-md bg-primary/10 text-primary"
        aria-hidden="true"
      >
        {icon}
      </span>
      {isLoading ? (
        <span className="flex flex-col gap-1 min-w-0">
          <span className="h-4 w-8 sm:w-10 bg-muted rounded animate-pulse" />
          <span className="h-2.5 w-10 sm:w-14 bg-muted rounded animate-pulse" />
        </span>
      ) : (
        <span className="flex flex-col min-w-0 leading-none">
          <span className="text-sm sm:text-base font-bold text-foreground tabular-nums tracking-tight truncate">
            {value}
          </span>
          <span className="text-[10px] font-medium text-muted-foreground whitespace-nowrap mt-0.5 truncate">
            <span className="sm:hidden">{shortLabel}</span>
            <span className="hidden sm:inline">{label}</span>
          </span>
        </span>
      )}
    </div>
  );
}

export function TrafficLightsHeaderStats({
  totalMembers,
  averageScore,
  isLoading,
}: {
  totalMembers: number;
  averageScore: number;
  isLoading?: boolean;
}) {
  return (
    <div className="grid grid-cols-2 gap-1.5 sm:flex sm:items-center sm:gap-2 w-full sm:w-auto shrink-0">
      <HeaderStat
        label="Total Members"
        shortLabel="Members"
        value={String(totalMembers)}
        icon={<Users className="h-3.5 w-3.5 sm:h-4 sm:w-4" />}
        isLoading={isLoading}
        className="w-full sm:w-auto"
      />
      <HeaderStat
        label="Average Score"
        shortLabel="Avg"
        value={averageScore.toFixed(1)}
        icon={<TrendingUp className="h-3.5 w-3.5 sm:h-4 sm:w-4" />}
        isLoading={isLoading}
        className="w-full sm:w-auto"
      />
    </div>
  );
}
