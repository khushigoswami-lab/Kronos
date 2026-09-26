"use client";

import { Card, CardContent } from "@/components/ui/card";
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

interface StatusCardProps {
  label: string;
  count: number;
  bgClass: string;
  isLoading?: boolean;
}

function StatusCard({ label, count, bgClass, isLoading }: StatusCardProps) {
  return (
    <Card className={cn("transition-all duration-150 hover:shadow-md border-0 h-full", bgClass)}>
      <CardContent className="p-3 text-center h-full flex flex-col justify-center">
        {isLoading ? (
          <>
            <div className="h-8 w-12 bg-white/20 rounded mx-auto mb-1 animate-pulse" />
            <div className="h-4 w-16 bg-white/20 rounded mx-auto animate-pulse" />
          </>
        ) : (
          <>
            <div className="text-2xl sm:text-3xl font-bold text-white tabular-nums">{count}</div>
            <div className="text-xs sm:text-sm font-medium text-white/90">{label}</div>
          </>
        )}
      </CardContent>
    </Card>
  );
}

function MetricCard({
  label,
  value,
  icon,
  isLoading,
}: {
  label: string;
  value: string;
  icon: React.ReactNode;
  isLoading?: boolean;
}) {
  return (
    <Card className="h-full transition-all duration-150 hover:shadow-md">
      <CardContent className="p-3 flex items-center gap-2.5 h-full">
        <div className="p-2 bg-status-info rounded-lg shrink-0">{icon}</div>
        <div className="min-w-0">
          {isLoading ? (
            <>
              <div className="h-6 w-10 bg-muted rounded mb-1 animate-pulse" />
              <div className="h-3 w-16 bg-muted rounded animate-pulse" />
            </>
          ) : (
            <>
              <div className="text-xl sm:text-2xl font-bold tabular-nums leading-tight">{value}</div>
              <div className="text-[11px] sm:text-xs text-muted-foreground truncate">{label}</div>
            </>
          )}
        </div>
      </CardContent>
    </Card>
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
    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2 sm:gap-3">
      <StatusCard
        label="Green"
        count={greenCount}
        bgClass="bg-traffic-green"
        isLoading={isLoading}
      />
      <StatusCard
        label="Amber"
        count={amberCount}
        bgClass="bg-traffic-orange"
        isLoading={isLoading}
      />
      <StatusCard
        label="Red"
        count={redCount}
        bgClass="bg-traffic-red"
        isLoading={isLoading}
      />
      <StatusCard
        label="Grey"
        count={greyCount}
        bgClass="bg-traffic-grey"
        isLoading={isLoading}
      />
      <MetricCard
        label="Total Members"
        value={String(totalMembers)}
        icon={<Users className="h-4 w-4 sm:h-5 sm:w-5 text-status-info-text" aria-hidden="true" />}
        isLoading={isLoading}
      />
      <MetricCard
        label="Average Score"
        value={averageScore.toFixed(1)}
        icon={<TrendingUp className="h-4 w-4 sm:h-5 sm:w-5 text-status-info-text" aria-hidden="true" />}
        isLoading={isLoading}
      />
    </div>
  );
}

export default SummaryCards;
