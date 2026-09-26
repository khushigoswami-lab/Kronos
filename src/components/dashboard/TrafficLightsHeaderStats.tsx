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
        "inline-flex items-center gap-1.5 rounded-md border border-border/80 bg-muted/50 px-2 py-1",
        className
      )}
      aria-label={`${label}: ${value}`}
    >
      <span className="text-muted-foreground shrink-0" aria-hidden="true">
        {icon}
      </span>
      {isLoading ? (
        <span className="h-4 w-10 bg-muted-foreground/20 rounded animate-pulse" />
      ) : (
        <>
          <span className="text-sm font-semibold text-foreground tabular-nums leading-none">
            {value}
          </span>
          <span className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground whitespace-nowrap">
            {label}
          </span>
        </>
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
    <div className="hidden sm:flex items-center gap-1.5 shrink-0">
      <HeaderStat
        label="Members"
        value={String(totalMembers)}
        icon={<Users className="h-3.5 w-3.5" />}
        isLoading={isLoading}
      />
      <HeaderStat
        label="Avg"
        value={averageScore.toFixed(1)}
        icon={<TrendingUp className="h-3.5 w-3.5" />}
        isLoading={isLoading}
      />
    </div>
  );
}
