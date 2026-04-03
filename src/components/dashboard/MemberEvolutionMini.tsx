"use client";

import { useMemo } from "react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { TrendIndicator } from "./TrendIndicator";
import { cn } from "@/lib/utils";

interface MonthlyScore {
  id: string;
  month: string;
  totalScore: number;
  colorStatus: string;
}

interface MemberEvolutionMiniProps {
  monthlyScores: MonthlyScore[];
  className?: string;
}

const colorStatusToHex: Record<string, string> = {
  GREEN: "var(--traffic-green)",
  AMBER: "var(--traffic-orange)",
  RED: "var(--traffic-red)",
  GREY: "var(--traffic-grey)",
};

export function MemberEvolutionMini({ monthlyScores, className }: MemberEvolutionMiniProps) {
  // Sort scores by month (ascending)
  const sortedScores = useMemo(() => {
    return [...monthlyScores].sort((a, b) => a.month.localeCompare(b.month));
  }, [monthlyScores]);

  // Calculate trend
  const trendData = useMemo(() => {
    if (sortedScores.length < 2) {
      return { trend: "stable" as const, change: null, firstHalfAvg: null, secondHalfAvg: null };
    }

    const midpoint = Math.floor(sortedScores.length / 2);
    const firstHalf = sortedScores.slice(0, midpoint);
    const secondHalf = sortedScores.slice(midpoint);

    const firstHalfAvg = firstHalf.reduce((sum, s) => sum + s.totalScore, 0) / firstHalf.length;
    const secondHalfAvg = secondHalf.reduce((sum, s) => sum + s.totalScore, 0) / secondHalf.length;
    const change = secondHalfAvg - firstHalfAvg;
    const percentChange = firstHalfAvg > 0 ? (change / firstHalfAvg) * 100 : 0;

    let trend: "improving" | "declining" | "stable" = "stable";
    if (percentChange > 5) {
      trend = "improving";
    } else if (percentChange < -5) {
      trend = "declining";
    }

    return {
      trend,
      change: Math.round(change * 10) / 10,
      firstHalfAvg: Math.round(firstHalfAvg * 10) / 10,
      secondHalfAvg: Math.round(secondHalfAvg * 10) / 10,
    };
  }, [sortedScores]);

  // Calculate average
  const average = useMemo(() => {
    if (sortedScores.length === 0) return null;
    const sum = sortedScores.reduce((acc, s) => acc + s.totalScore, 0);
    return Math.round((sum / sortedScores.length) * 10) / 10;
  }, [sortedScores]);

  // Calculate max score for scaling the chart
  const maxScore = useMemo(() => {
    if (sortedScores.length === 0) return 100;
    return Math.max(...sortedScores.map((s) => s.totalScore), 100);
  }, [sortedScores]);

  // Format month for display
  const formatMonth = (monthStr: string) => {
    const [, mo] = monthStr.split("-");
    const date = new Date(2024, parseInt(mo) - 1, 1);
    return date.toLocaleDateString("en-US", { month: "short" });
  };

  if (sortedScores.length === 0) {
    return null;
  }

  return (
    <Card className={className}>
      <CardHeader>
        <div className="flex items-center justify-between">
          <div>
            <CardTitle>Score Evolution</CardTitle>
            <CardDescription>
              {sortedScores.length} month{sortedScores.length !== 1 ? "s" : ""} of history
            </CardDescription>
          </div>
          <div className="flex items-center gap-3">
            {average !== null && (
              <div className="text-right">
                <div className="text-2xl font-bold">{average}</div>
                <div className="text-xs text-muted-foreground">Average</div>
              </div>
            )}
            <TrendIndicator
              trend={trendData.trend}
              change={trendData.change}
              firstHalfAvg={trendData.firstHalfAvg}
              secondHalfAvg={trendData.secondHalfAvg}
            />
          </div>
        </div>
      </CardHeader>
      <CardContent>
        {/* Mini bar chart */}
        <div className="flex items-end gap-1 h-24">
          {sortedScores.map((score, index) => {
            const height = (score.totalScore / maxScore) * 100;
            const color = colorStatusToHex[score.colorStatus] || "var(--traffic-grey)";

            return (
              <div
                key={score.id}
                className="flex-1 flex flex-col items-center group"
              >
                <div className="relative w-full flex justify-center">
                  <div
                    className="w-full max-w-[40px] rounded-t transition-all duration-200 group-hover:opacity-80"
                    style={{
                      height: `${height}%`,
                      minHeight: "4px",
                      backgroundColor: color,
                    }}
                  />
                  {/* Tooltip on hover */}
                  <div className="absolute -top-8 left-1/2 -translate-x-1/2 bg-popover text-popover-foreground text-xs px-2 py-1 rounded shadow-md opacity-0 group-hover:opacity-100 transition-opacity whitespace-nowrap pointer-events-none z-10">
                    {score.totalScore}
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {/* Month labels */}
        <div className="flex gap-1 mt-2">
          {sortedScores.map((score) => (
            <div
              key={score.id}
              className="flex-1 text-center text-xs text-muted-foreground truncate"
            >
              {formatMonth(score.month)}
            </div>
          ))}
        </div>

        {/* Score labels for alternating months */}
        <div className="flex gap-1 mt-1">
          {sortedScores.map((score, index) => (
            <div
              key={score.id}
              className={cn(
                "flex-1 text-center text-xs font-medium",
                index % 2 === 0 ? "visible" : "invisible"
              )}
            >
              {score.totalScore}
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}
