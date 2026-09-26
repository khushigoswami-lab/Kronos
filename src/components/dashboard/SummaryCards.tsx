"use client";

import { Card, CardContent } from "@/components/ui/card";
import { cn } from "@/lib/utils";

interface SummaryCardsProps {
  greenCount: number;
  amberCount: number;
  redCount: number;
  greyCount?: number;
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

export function SummaryCards({
  greenCount,
  amberCount,
  redCount,
  greyCount = 0,
  isLoading = false,
}: SummaryCardsProps) {
  return (
    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 sm:gap-3">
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
    </div>
  );
}

export default SummaryCards;
