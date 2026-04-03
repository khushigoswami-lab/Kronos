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
  color: string;
  bgColor: string;
  isLoading?: boolean;
}

function StatusCard({ label, count, color, bgColor, isLoading }: StatusCardProps) {
  return (
    <Card className={cn("transition-all duration-150 hover:shadow-md", bgColor)}>
      <CardContent className="p-3 text-center">
        {isLoading ? (
          <>
            <div className="h-8 w-12 bg-muted/50 rounded mx-auto mb-1 animate-pulse" />
            <div className="h-4 w-16 bg-muted/50 rounded mx-auto animate-pulse" />
          </>
        ) : (
          <>
            <div className={cn("text-3xl font-bold", color)}>{count}</div>
            <div className={cn("text-sm font-medium", color)}>{label}</div>
          </>
        )}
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
    <div className="space-y-4">
      {/* Status Distribution Cards - Green, Amber, Red, Grey */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <StatusCard
          label="Green"
          count={greenCount}
          color="text-traffic-green-surface-text"
          bgColor="bg-traffic-green-surface border-traffic-green-surface-border"
          isLoading={isLoading}
        />
        <StatusCard
          label="Amber"
          count={amberCount}
          color="text-traffic-orange-surface-text"
          bgColor="bg-traffic-orange-surface border-traffic-orange-surface-border"
          isLoading={isLoading}
        />
        <StatusCard
          label="Red"
          count={redCount}
          color="text-traffic-red-surface-text"
          bgColor="bg-traffic-red-surface border-traffic-red-surface-border"
          isLoading={isLoading}
        />
        <StatusCard
          label="Grey"
          count={greyCount}
          color="text-traffic-grey-surface-text"
          bgColor="bg-traffic-grey-surface border-traffic-grey-surface-border"
          isLoading={isLoading}
        />
      </div>

      {/* Total and Average Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <Card>
          <CardContent className="p-3 flex items-center gap-4">
            <div className="p-3 bg-status-info rounded-lg">
              <Users className="h-6 w-6 text-status-info-text" aria-hidden="true" />
            </div>
            <div>
              {isLoading ? (
                <>
                  <div className="h-7 w-12 bg-muted rounded mb-1 animate-pulse" />
                  <div className="h-4 w-24 bg-muted rounded animate-pulse" />
                </>
              ) : (
                <>
                  <div className="text-2xl font-bold">{totalMembers}</div>
                  <div className="text-sm text-muted-foreground">
                    Total Members
                  </div>
                </>
              )}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-3 flex items-center gap-4">
            <div className="p-3 bg-status-info rounded-lg">
              <TrendingUp className="h-6 w-6 text-status-info-text" aria-hidden="true" />
            </div>
            <div>
              {isLoading ? (
                <>
                  <div className="h-7 w-16 bg-muted rounded mb-1 animate-pulse" />
                  <div className="h-4 w-24 bg-muted rounded animate-pulse" />
                </>
              ) : (
                <>
                  <div className="text-2xl font-bold">{averageScore.toFixed(1)}</div>
                  <div className="text-sm text-muted-foreground">
                    Average Score
                  </div>
                </>
              )}
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

export default SummaryCards;
