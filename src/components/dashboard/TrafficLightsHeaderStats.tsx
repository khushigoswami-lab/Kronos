"use client";

import { Users, TrendingUp } from "lucide-react";
import { cn } from "@/lib/utils";

interface HeaderStatProps {
  label: string;
  value: string;
  icon: React.ReactNode;
  isLoading?: boolean;
  className?: string;
}

/** Compact header metric — sits beside the page title instead of a full card. */
export function HeaderStat({ label, value, icon, isLoading, className }: HeaderStatProps) {
  return (
    <div
      className={cn(
        "inline-flex items-center gap-2 rounded-lg border border-border bg-card px-2.5 py-1.5 shadow-sm",
        "ring-1 ring-primary/15",
        className
      )}
      aria-label={`${label}: ${value}`}
    >
      <span
        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-primary/10 text-primary"
        aria-hidden="true"
      >
        {icon}
      </span>
      {isLoading ? (
        <span className="flex flex-col gap-1">
          <span className="h-4 w-10 bg-muted rounded animate-pulse" />
          <span className="h-2.5 w-14 bg-muted rounded animate-pulse" />
        </span>
      ) : (
        <span className="flex flex-col min-w-0 leading-none">
          <span className="text-base font-bold text-foreground tabular-nums tracking-tight">
            {value}
          </span>
          <span className="text-[10px] font-medium text-muted-foreground whitespace-nowrap mt-0.5">
            {label}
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
    <div className="flex items-center gap-2 shrink-0">
      <HeaderStat
        label="Total Members"
        value={String(totalMembers)}
        icon={<Users className="h-4 w-4" />}
        isLoading={isLoading}
      />
      <HeaderStat
        label="Average Score"
        value={averageScore.toFixed(1)}
        icon={<TrendingUp className="h-4 w-4" />}
        isLoading={isLoading}
      />
    </div>
  );
}
