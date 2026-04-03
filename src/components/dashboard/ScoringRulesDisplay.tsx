"use client";

import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ScoringRuleCard } from "./ScoringRuleCard";
import { METRIC_NAMES, type MetricName } from "@/lib/validations/scoring-rules";
import type { ScoringRuleData } from "@/hooks/useScoringRules";
import type { TotalScoreThreshold } from "@/lib/validations/scoring-rules";
import { TRAFFIC_LIGHT_COLORS } from "@/lib/constants/colors";

interface ScoringRulesDisplayProps {
  rules: ScoringRuleData[];
  totalScoreThresholds: TotalScoreThreshold[];
  isCustom?: boolean;
  chapterName?: string;
}

export function ScoringRulesDisplay({
  rules,
  totalScoreThresholds,
  isCustom = false,
  chapterName,
}: ScoringRulesDisplayProps) {
  // Create a map for quick lookup
  const rulesMap = new Map(rules.map((r) => [r.metricName, r]));

  // Separate participation and contribution metrics
  const participationMetrics: MetricName[] = ["attendance", "one_to_one", "ceu"];
  const contributionMetrics: MetricName[] = ["referral", "tyfcb", "visitor", "sponsor"];

  // Calculate max scores per category
  const participationMax = participationMetrics.reduce(
    (sum, m) => sum + (rulesMap.get(m)?.maxScore ?? 0),
    0
  );
  const contributionMax = contributionMetrics.reduce(
    (sum, m) => sum + (rulesMap.get(m)?.maxScore ?? 0),
    0
  );

  // Sort total score thresholds by minValue descending
  const sortedTotalThresholds = [...totalScoreThresholds].sort(
    (a, b) => b.minValue - a.minValue
  );

  return (
    <div className="space-y-8">
      {/* Header */}
      {isCustom && chapterName && (
        <div className="flex items-center gap-2">
          <Badge variant="secondary">Custom Rules</Badge>
          <span className="text-sm text-muted-foreground">for {chapterName}</span>
        </div>
      )}

      {/* Total Score Thresholds */}
      <Card>
        <CardHeader>
          <CardTitle>Total Score Color Status</CardTitle>
          <CardDescription>
            The total score (max 100) determines the overall color status
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="flex flex-wrap gap-4">
            {sortedTotalThresholds.map((threshold) => (
              <div
                key={threshold.label}
                className="flex items-center gap-3 px-4 py-2 rounded-lg border"
                style={{ borderColor: threshold.color }}
              >
                <div
                  className="w-8 h-8 rounded-full shadow-sm"
                  style={{ backgroundColor: threshold.color }}
                />
                <div>
                  <div className="font-medium capitalize">{threshold.label}</div>
                  <div className="text-sm text-muted-foreground">
                    {threshold.maxValue
                      ? `${threshold.minValue} - ${threshold.maxValue - 1}`
                      : `≥ ${threshold.minValue}`}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      {/* Participation Metrics (40%) */}
      <div>
        <div className="flex items-center justify-between mb-4">
          <div>
            <h2 className="text-lg font-semibold">Participation Metrics</h2>
            <p className="text-sm text-muted-foreground">
              Weekly engagement measurements
            </p>
          </div>
          <Badge variant="outline" className="text-lg">
            {participationMax} points
          </Badge>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {participationMetrics.map((metricName) => {
            const rule = rulesMap.get(metricName);
            if (!rule) return null;
            return (
              <ScoringRuleCard
                key={metricName}
                metricName={metricName}
                thresholds={rule.thresholds}
                maxScore={rule.maxScore}
                measurementPeriod={rule.measurementPeriod}
              />
            );
          })}
        </div>
      </div>

      {/* Contribution Metrics (60%) */}
      <div>
        <div className="flex items-center justify-between mb-4">
          <div>
            <h2 className="text-lg font-semibold">Contribution Metrics</h2>
            <p className="text-sm text-muted-foreground">
              Business development and chapter growth
            </p>
          </div>
          <Badge variant="outline" className="text-lg">
            {contributionMax} points
          </Badge>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          {contributionMetrics.map((metricName) => {
            const rule = rulesMap.get(metricName);
            if (!rule) return null;
            return (
              <ScoringRuleCard
                key={metricName}
                metricName={metricName}
                thresholds={rule.thresholds}
                maxScore={rule.maxScore}
                measurementPeriod={rule.measurementPeriod}
              />
            );
          })}
        </div>
      </div>

      {/* Summary */}
      <Card>
        <CardHeader>
          <CardTitle>Scoring Summary</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <div className="text-center p-4 bg-status-info rounded-lg">
              <div className="text-3xl font-bold text-status-info-text">
                {participationMax}
              </div>
              <div className="text-sm text-muted-foreground mt-1">
                Participation (40%)
              </div>
              <div className="text-xs text-muted-foreground mt-1">
                Attendance + 1-2-1s + CEUs
              </div>
            </div>
            <div className="text-center p-4 bg-status-success rounded-lg">
              <div className="text-3xl font-bold text-status-success-text">
                {contributionMax}
              </div>
              <div className="text-sm text-muted-foreground mt-1">
                Contribution (60%)
              </div>
              <div className="text-xs text-muted-foreground mt-1">
                Referrals + TYFCB + Visitors + Sponsors
              </div>
            </div>
            <div className="text-center p-4 bg-muted rounded-lg">
              <div className="text-3xl font-bold text-foreground">
                {participationMax + contributionMax}
              </div>
              <div className="text-sm text-muted-foreground mt-1">
                Total Maximum
              </div>
              <div className="text-xs text-muted-foreground mt-1">
                Combined score
              </div>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
