"use client";

import { useState, useEffect, memo } from "react";
import { useEvolution, type MemberEvolution } from "@/hooks/useEvolution";
import { useDataRange } from "@/hooks/useDataRange";
import { EvolutionCell, AverageCell } from "./EvolutionCell";
import { TrendIndicator } from "./TrendIndicator";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

interface EvolutionGridProps {
  chapterId: string;
}

type SortBy = "name" | "average";
type SortOrder = "asc" | "desc";

export function EvolutionGrid({ chapterId }: EvolutionGridProps) {
  const currentYear = new Date().getFullYear();
  const [year, setYear] = useState<number | null>(null);
  const [sortBy, setSortBy] = useState<SortBy>("average");
  const [sortOrder, setSortOrder] = useState<SortOrder>("desc");

  // Fetch available data range to determine smart defaults
  const { data: dataRange, isLoading: isLoadingRange } = useDataRange(chapterId);

  // Set year to latest year with data once loaded
  useEffect(() => {
    if (dataRange?.latestYear && year === null) {
      setYear(dataRange.latestYear);
    } else if (!isLoadingRange && year === null) {
      setYear(currentYear);
    }
  }, [dataRange, year, currentYear, isLoadingRange]);

  const { data, isLoading, error } = useEvolution({
    chapterId,
    year: year ?? currentYear,
    sortBy,
    sortOrder,
  });

  // Format month header (e.g., "2024-01" -> "Jan")
  const formatMonthHeader = (monthStr: string) => {
    const [, mo] = monthStr.split("-");
    const date = new Date(2024, parseInt(mo) - 1, 1);
    return date.toLocaleDateString("en-US", { month: "short" });
  };

  const toggleSortOrder = () => {
    setSortOrder((prev) => (prev === "asc" ? "desc" : "asc"));
  };

  // Use years from data range if available, otherwise fall back to last 5 years
  const years = dataRange?.yearsWithData?.length
    ? dataRange.yearsWithData
    : Array.from({ length: 5 }, (_, i) => currentYear - i);

  if (isLoading || isLoadingRange || year === null) {
    return <EvolutionGridSkeleton />;
  }

  if (error) {
    return (
      <Card>
        <CardContent className="py-8">
          <div className="text-center text-status-error-text">
            Failed to load evolution data: {error.message}
          </div>
        </CardContent>
      </Card>
    );
  }

  if (!data || data.members.length === 0) {
    return (
      <Card>
        <CardContent className="py-8">
          <div className="text-center text-muted-foreground">
            No score data available for {year}
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader className="pb-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <CardTitle>Score Evolution</CardTitle>
          <div className="flex items-center gap-2">
            <Select value={String(year)} onValueChange={(v) => setYear(parseInt(v))}>
              <SelectTrigger className="w-[100px]">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {years.map((y) => (
                  <SelectItem key={y} value={String(y)}>
                    {y}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Select value={sortBy} onValueChange={(v) => setSortBy(v as SortBy)}>
              <SelectTrigger className="w-[120px]">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="average">Sort by Avg</SelectItem>
                <SelectItem value="name">Sort by Name</SelectItem>
              </SelectContent>
            </Select>

            <Button variant="outline" size="sm" onClick={toggleSortOrder}>
              {sortOrder === "desc" ? "↓ Desc" : "↑ Asc"}
            </Button>
          </div>
        </div>

        {/* Summary */}
        <div className="flex flex-wrap gap-2 sm:gap-4 mt-4 text-xs sm:text-sm">
          <div className="flex items-center gap-1 sm:gap-2">
            <span className="text-muted-foreground">Chapter Avg:</span>
            <span className="font-medium">{data.summary.chapterAverage.toFixed(1)}</span>
          </div>
          <div className="flex items-center gap-1 sm:gap-2">
            <TrendIndicator trend="improving" />
            <span>{data.summary.improvingCount} improving</span>
          </div>
          <div className="flex items-center gap-1 sm:gap-2">
            <TrendIndicator trend="stable" />
            <span>{data.summary.stableCount} stable</span>
          </div>
          <div className="flex items-center gap-1 sm:gap-2">
            <TrendIndicator trend="declining" />
            <span>{data.summary.decliningCount} declining</span>
          </div>
        </div>
      </CardHeader>

      <CardContent>
        {/* Mobile scroll hint */}
        <div className="lg:hidden px-4 py-2 text-xs text-muted-foreground text-center bg-muted/30 rounded-md mb-3">
          ← Swipe to view all months →
        </div>
        <div className="overflow-x-auto touch-pan-x">
          <table className="w-full border-collapse">
            <thead>
              <tr className="border-b">
                <th className="text-left py-1.5 sm:py-2 px-1 sm:px-2 font-medium text-xs sm:text-sm sticky left-0 bg-background z-10 min-w-[120px] sm:min-w-[180px]">
                  Member
                </th>
                <th className="text-center py-1.5 sm:py-2 px-0.5 sm:px-1 font-medium text-xs sm:text-sm w-11 sm:w-14">
                  Avg
                </th>
                <th className="text-center py-1.5 sm:py-2 px-0.5 sm:px-1 font-medium text-xs sm:text-sm w-9 sm:w-12">
                  Trend
                </th>
                {data.months.map((month) => (
                  <th
                    key={month}
                    className="text-center py-1.5 sm:py-2 px-0.5 sm:px-1 font-medium text-xs sm:text-sm w-9 sm:w-12"
                  >
                    {formatMonthHeader(month)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {data.members.map((member) => (
                <MemberRow key={member.memberId} member={member} months={data.months} />
              ))}
            </tbody>
          </table>
        </div>
      </CardContent>
    </Card>
  );
}

interface MemberRowProps {
  member: MemberEvolution;
  months: string[];
}

// Memoized row component to prevent unnecessary re-renders
const MemberRow = memo(function MemberRow({ member, months }: MemberRowProps) {
  return (
    <tr className="border-b hover:bg-muted/50 transition-colors duration-150 ease-out">
      <td className="py-1.5 sm:py-2 px-1 sm:px-2 sticky left-0 bg-background z-10">
        <div className="min-w-[120px] sm:min-w-[180px]">
          <div className="font-medium text-xs sm:text-sm truncate" title={member.memberName}>
            {member.memberName}
          </div>
          {member.company && member.company !== "TBD" && (
            <div className="text-[10px] sm:text-xs text-muted-foreground truncate" title={member.company}>
              {member.company}
            </div>
          )}
        </div>
      </td>
      <td className="py-1.5 sm:py-2 px-0.5 sm:px-1 w-11 sm:w-14">
        <AverageCell average={member.average} color={member.averageColor} />
      </td>
      <td className="py-1.5 sm:py-2 px-0.5 sm:px-1 w-9 sm:w-12">
        <TrendIndicator
          trend={member.trend}
          change={member.trendData.change}
          firstHalfAvg={member.trendData.firstHalfAvg}
          secondHalfAvg={member.trendData.secondHalfAvg}
        />
      </td>
      {months.map((month) => {
        const score = member.scores[month];
        return (
          <td key={month} className="py-1.5 sm:py-2 px-0.5 sm:px-1 w-9 sm:w-12">
            <EvolutionCell
              score={score?.totalScore ?? null}
              color={score?.color ?? "var(--traffic-grey)"}
              month={month}
            />
          </td>
        );
      })}
    </tr>
  );
});

function EvolutionGridSkeleton() {
  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between">
          <Skeleton className="h-6 w-40" />
          <div className="flex gap-2">
            <Skeleton className="h-9 w-24" />
            <Skeleton className="h-9 w-28" />
            <Skeleton className="h-9 w-16" />
          </div>
        </div>
      </CardHeader>
      <CardContent>
        <div className="space-y-3">
          {Array.from({ length: 8 }).map((_, i) => (
            <div key={i} className="flex items-center gap-2">
              <Skeleton className="h-10 w-[180px]" />
              <Skeleton className="h-10 w-12" />
              <Skeleton className="h-6 w-6" />
              {Array.from({ length: 12 }).map((_, j) => (
                <Skeleton key={j} className="h-10 w-10" />
              ))}
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}
