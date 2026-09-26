"use client";

import { cn } from "@/lib/utils";
import { Users, TrendingUp } from "lucide-react";

interface SummaryCardsProps {
  totalMembers: number;
  greenCount: number;
  amberCount: number;
  redCount: number;
  greyCount?: number;
  averageScore: number;
  isLoading?: boolean;
}

function StatusChip({
  label,
  count,
  toneClass,
  isLoading,
}: {
  label: string;
  count: number;
  toneClass: string;
  isLoading?: boolean;
}) {
  return (
    <div
      className={cn(
        "flex items-center gap-2 rounded-md px-2.5 py-1.5 text-white min-w-0",
        toneClass
      )}
      aria-label={`${label}: ${count}`}
    >
      {isLoading ? (
        <div className="h-4 w-16 bg-white/20 rounded animate-pulse" />
      ) : (
        <>
          <span className="text-lg font-bold tabular-nums leading-none">{count}</span>
          <span className="text-[11px] font-medium uppercase tracking-wide text-white/90 truncate">
            {label}
          </span>
        </>
      )}
    </div>
  );
}

export function SummaryCards({
  totalMembers,
  greenCount,
  amberCount,
  redCount,
  greyCount = 0,
  averageScore,
  isLoading = false,
}: SummaryCardsProps) {
  return (
    <div
      className="flex flex-wrap items-center gap-2 rounded-lg border border-border bg-card/60 p-2"
      role="group"
      aria-label="Traffic light summary"
    >
      <StatusChip label="Green" count={greenCount} toneClass="bg-traffic-green" isLoading={isLoading} />
      <StatusChip label="Amber" count={amberCount} toneClass="bg-traffic-orange" isLoading={isLoading} />
      <StatusChip label="Red" count={redCount} toneClass="bg-traffic-red" isLoading={isLoading} />
      <StatusChip label="Grey" count={greyCount} toneClass="bg-traffic-grey" isLoading={isLoading} />

      <div className="hidden sm:block h-6 w-px bg-border mx-1" aria-hidden="true" />

      <div className="flex items-center gap-3 text-sm text-muted-foreground px-1">
        <span className="inline-flex items-center gap-1.5">
          <Users className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          {isLoading ? (
            <span className="h-4 w-16 bg-muted rounded animate-pulse inline-block" />
          ) : (
            <>
              <span className="font-semibold text-foreground tabular-nums">{totalMembers}</span>
              <span className="hidden md:inline">members</span>
            </>
          )}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <TrendingUp className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          {isLoading ? (
            <span className="h-4 w-12 bg-muted rounded animate-pulse inline-block" />
          ) : (
            <>
              <span className="font-semibold text-foreground tabular-nums">
                {averageScore.toFixed(1)}
              </span>
              <span className="hidden md:inline">avg</span>
            </>
          )}
        </span>
      </div>
    </div>
  );
}

export default SummaryCards;
