"use client";

import { Card, CardContent } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { Users, TrendingUp } from "lucide-react";

interface SummaryCardsProps {
  totalMembers: number;
  greenCount: number;
  yellowCount: number;
  orangeCount: number;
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
            <div className="h-8 w-12 bg-gray-200/50 rounded mx-auto mb-1 animate-pulse" />
            <div className="h-4 w-16 bg-gray-200/50 rounded mx-auto animate-pulse" />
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
  yellowCount,
  orangeCount,
  redCount,
  greyCount = 0,
  averageScore,
  isLoading = false,
}: SummaryCardsProps) {
  return (
    <div className="space-y-4">
      {/* Status Distribution Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <StatusCard
          label="Green"
          count={greenCount}
          color="text-green-700"
          bgColor="bg-green-50 border-green-200"
          isLoading={isLoading}
        />
        <StatusCard
          label="Yellow"
          count={yellowCount}
          color="text-yellow-700"
          bgColor="bg-yellow-50 border-yellow-200"
          isLoading={isLoading}
        />
        <StatusCard
          label="Orange"
          count={orangeCount}
          color="text-orange-700"
          bgColor="bg-orange-50 border-orange-200"
          isLoading={isLoading}
        />
        <StatusCard
          label="Red"
          count={redCount}
          color="text-red-700"
          bgColor="bg-red-50 border-red-200"
          isLoading={isLoading}
        />
      </div>

      {/* Total and Average Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <Card>
          <CardContent className="p-3 flex items-center gap-4">
            <div className="p-3 bg-blue-100 rounded-lg">
              <Users className="h-6 w-6 text-blue-600" aria-hidden="true" />
            </div>
            <div>
              {isLoading ? (
                <>
                  <div className="h-7 w-12 bg-gray-200 rounded mb-1 animate-pulse" />
                  <div className="h-4 w-24 bg-gray-100 rounded animate-pulse" />
                </>
              ) : (
                <>
                  <div className="text-2xl font-bold">{totalMembers}</div>
                  <div className="text-sm text-muted-foreground">
                    Total Members{greyCount > 0 ? ` (${greyCount} with no data)` : ""}
                  </div>
                </>
              )}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-3 flex items-center gap-4">
            <div className="p-3 bg-purple-100 rounded-lg">
              <TrendingUp className="h-6 w-6 text-purple-600" aria-hidden="true" />
            </div>
            <div>
              {isLoading ? (
                <>
                  <div className="h-7 w-16 bg-gray-200 rounded mb-1 animate-pulse" />
                  <div className="h-4 w-24 bg-gray-100 rounded animate-pulse" />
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
