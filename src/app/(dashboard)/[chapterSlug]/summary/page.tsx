"use client";

import { useState } from "react";
import { useChapterContext } from "@/contexts/ChapterContext";
import { useSummary } from "@/hooks/useSummary";
import { ScoreTrendChart } from "@/components/charts/ScoreTrendChart";
import { ColorDistributionChart } from "@/components/charts/ColorDistributionChart";
import { MetricBreakdownChart } from "@/components/charts/MetricBreakdownChart";
import { StatCard, ColorStatCard } from "@/components/dashboard/StatCard";
import { TopPerformersList } from "@/components/dashboard/TopPerformersList";
import { NeedsAttentionList } from "@/components/dashboard/NeedsAttentionList";
import { MostImprovedCard } from "@/components/dashboard/MostImprovedCard";
import { Card, CardContent } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { TrendingUp, TrendingDown, Minus, Users } from "lucide-react";

type DateRange = "6m" | "12m" | "ytd";

function getDateRange(range: DateRange): { startMonth: string; endMonth: string } {
  const now = new Date();
  const endMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;

  let startMonth: string;

  switch (range) {
    case "6m": {
      const startDate = new Date(now.getFullYear(), now.getMonth() - 5, 1);
      startMonth = `${startDate.getFullYear()}-${String(startDate.getMonth() + 1).padStart(2, "0")}`;
      break;
    }
    case "12m": {
      const startDate = new Date(now.getFullYear(), now.getMonth() - 11, 1);
      startMonth = `${startDate.getFullYear()}-${String(startDate.getMonth() + 1).padStart(2, "0")}`;
      break;
    }
    case "ytd": {
      startMonth = `${now.getFullYear()}-01`;
      break;
    }
    default:
      startMonth = `${now.getFullYear()}-01`;
  }

  return { startMonth, endMonth };
}

export default function SummaryPage() {
  const { selectedChapterId, isLoading: isChapterLoading, selectedChapter } = useChapterContext();
  const [dateRange, setDateRange] = useState<DateRange>("12m");

  const { startMonth, endMonth } = getDateRange(dateRange);

  const { data, isLoading, error } = useSummary({
    chapterId: selectedChapterId,
    startMonth,
    endMonth,
  });

  if (isChapterLoading) {
    return (
      <div className="space-y-4">
        <h1 className="text-2xl font-bold text-foreground">Chapter Summary</h1>
        <SummarySkeleton />
      </div>
    );
  }

  if (!selectedChapterId) {
    return (
      <div className="space-y-4">
        <h1 className="text-2xl font-bold text-foreground">Chapter Summary</h1>
        <Card>
          <CardContent className="py-8">
            <div className="text-center text-muted-foreground">
              Please select a chapter to view the summary.
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  if (isLoading) {
    return (
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold text-foreground">Chapter Summary</h1>
            {selectedChapter && (
              <p className="text-muted-foreground">{selectedChapter.name}</p>
            )}
          </div>
        </div>
        <SummarySkeleton />
      </div>
    );
  }

  if (error) {
    return (
      <div className="space-y-4">
        <h1 className="text-2xl font-bold text-foreground">Chapter Summary</h1>
        <Card>
          <CardContent className="py-8">
            <div className="text-center text-status-error-text">
              Failed to load summary data: {error.message}
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  if (!data) {
    return null;
  }

  const totalColorCount =
    data.colorDistribution.green +
    data.colorDistribution.amber +
    data.colorDistribution.red +
    data.colorDistribution.grey;

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-foreground">Chapter Summary</h1>
          {selectedChapter && (
            <p className="text-muted-foreground">{selectedChapter.name}</p>
          )}
        </div>
        <Select value={dateRange} onValueChange={(v) => setDateRange(v as DateRange)}>
          <SelectTrigger className="w-[180px]">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="6m">Last 6 Months</SelectItem>
            <SelectItem value="12m">Last 12 Months</SelectItem>
            <SelectItem value="ytd">Year to Date</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {/* Stats Row */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
        <ColorStatCard
          color="green"
          count={data.colorDistribution.green}
          total={totalColorCount}
        />
        <ColorStatCard
          color="amber"
          count={data.colorDistribution.amber}
          total={totalColorCount}
        />
        <ColorStatCard
          color="red"
          count={data.colorDistribution.red}
          total={totalColorCount}
        />
        <ColorStatCard
          color="grey"
          count={data.colorDistribution.grey}
          total={totalColorCount}
        />
        <StatCard
          title="Chapter Avg"
          value={data.overallStats.chapterAverage.toFixed(1)}
          trend={
            data.overallStats.change !== null
              ? {
                  value: data.overallStats.change,
                  direction:
                    data.overallStats.trend === "improving"
                      ? "up"
                      : data.overallStats.trend === "declining"
                      ? "down"
                      : "stable",
                }
              : undefined
          }
          icon={
            data.overallStats.trend === "improving" ? (
              <TrendingUp className="h-4 w-4 sm:h-5 sm:w-5 text-status-success-text" aria-hidden="true" />
            ) : data.overallStats.trend === "declining" ? (
              <TrendingDown className="h-4 w-4 sm:h-5 sm:w-5 text-status-error-text" aria-hidden="true" />
            ) : (
              <Minus className="h-4 w-4 sm:h-5 sm:w-5 text-muted-foreground" aria-hidden="true" />
            )
          }
          color={
            data.overallStats.trend === "improving"
              ? "var(--status-success-text)"
              : data.overallStats.trend === "declining"
              ? "var(--status-error-text)"
              : undefined
          }
        />
        <StatCard
          title="Active Members"
          value={data.overallStats.activeMembers}
          subtitle={`of ${data.overallStats.totalMembers} total`}
          icon={<Users className="h-4 w-4 sm:h-5 sm:w-5 text-status-info-text" aria-hidden="true" />}
          color="var(--status-info-text)"
        />
      </div>

      {/* Score Trend Chart - Full Width */}
      <ScoreTrendChart
        data={data.monthlyAverages}
        title="Score Trend Over Time"
        showThresholds
        height={300}
      />

      {/* Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <ColorDistributionChart
          data={data.colorDistribution}
          title="Member Distribution"
          height={280}
        />
        <MetricBreakdownChart
          data={data.metricAverages}
          title="Performance by Metric"
          height={280}
        />
      </div>

      {/* Lists Row */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <TopPerformersList performers={data.topPerformers} title="Top Performers" />
        <NeedsAttentionList members={data.needsAttention} title="Needs Attention" />
        <MostImprovedCard members={data.mostImproved} title="Most Improved" />
      </div>
    </div>
  );
}

function SummarySkeleton() {
  return (
    <div className="space-y-6">
      {/* Stats Row */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4">
        {Array.from({ length: 6 }).map((_, i) => (
          <Skeleton key={i} className="h-24" />
        ))}
      </div>

      {/* Trend Chart */}
      <Skeleton className="h-[350px]" />

      {/* Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Skeleton className="h-[330px]" />
        <Skeleton className="h-[330px]" />
      </div>

      {/* Lists Row */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <Skeleton className="h-[280px]" />
        <Skeleton className="h-[280px]" />
        <Skeleton className="h-[280px]" />
      </div>
    </div>
  );
}
