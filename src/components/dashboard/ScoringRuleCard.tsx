"use client";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { METRIC_INFO, type MetricName } from "@/lib/validations/scoring-rules";
import { Threshold } from "@/lib/validations/scoring-rules";

interface ScoringRuleCardProps {
  metricName: MetricName;
  thresholds: Threshold[];
  maxScore: number;
  measurementPeriod: string;
}

function formatThresholdRange(threshold: Threshold, isFirst: boolean): string {
  if (threshold.maxValue === null) {
    return `≥ ${threshold.minValue}`;
  }
  if (isFirst) {
    return `≥ ${threshold.minValue}`;
  }
  return `${threshold.minValue} - ${threshold.maxValue}`;
}

function formatMeasurementPeriod(period: string): string {
  switch (period) {
    case "weekly":
      return "Per Week Average";
    case "rolling_6_months":
      return "6-Month Rolling";
    default:
      return period;
  }
}

function formatMetricUnit(metricName: MetricName): string {
  switch (metricName) {
    case "attendance":
      return "%";
    case "one_to_one":
    case "ceu":
    case "referral":
      return "per week";
    case "tyfcb":
      return "× fee";
    case "visitor":
    case "sponsor":
      return "count";
    default:
      return "";
  }
}

export function ScoringRuleCard({
  metricName,
  thresholds,
  maxScore,
  measurementPeriod,
}: ScoringRuleCardProps) {
  const info = METRIC_INFO[metricName];

  // Sort thresholds by minValue descending (highest first)
  const sortedThresholds = [...thresholds].sort((a, b) => b.minValue - a.minValue);

  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between">
          <CardTitle className="text-base font-medium">
            {info.label}
          </CardTitle>
          <Badge variant="outline">Max: {maxScore}</Badge>
        </div>
        <p className="text-sm text-muted-foreground">{info.description}</p>
        <p className="text-xs text-muted-foreground">
          {formatMeasurementPeriod(measurementPeriod)} • {info.category}
        </p>
      </CardHeader>
      <CardContent>
        <div className="space-y-2">
          <div className="grid grid-cols-3 text-xs font-medium text-muted-foreground pb-1 border-b">
            <span>Threshold</span>
            <span className="text-center">Score</span>
            <span className="text-right">Color</span>
          </div>
          {sortedThresholds.map((threshold, index) => (
            <div
              key={index}
              className="grid grid-cols-3 items-center py-1.5 border-b border-border/50 last:border-0"
            >
              <span className="text-sm">
                {formatThresholdRange(threshold, index === 0)}{" "}
                <span className="text-muted-foreground text-xs">
                  {formatMetricUnit(metricName)}
                </span>
              </span>
              <span className="text-center font-medium">{threshold.score}</span>
              <div className="flex justify-end">
                <div
                  className="w-6 h-6 rounded-full border-2 border-background shadow-sm"
                  style={{ backgroundColor: threshold.color }}
                  title={threshold.color}
                />
              </div>
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}
