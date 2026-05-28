"use client";

import { useMemo } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { Target, TrendingUp, Award, BookOpen, ChevronDown } from "lucide-react";
import { CEUMethodsDialog } from "./CEUMethodsDialog";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import {
  calculateImprovementOpportunities,
  getEffectiveMeetingsInPeriod,
  type ImprovementOpportunity,
  type ThresholdStep,
  type TierInfo,
} from "@/lib/utils/improvement-calculator";
import { getTotalScoreBandInfo } from "@/lib/utils/threshold-helpers";
import { cn } from "@/lib/utils";

// Overall score segments matching the color band system
const OVERALL_SCORE_SEGMENTS = [
  { label: "grey", minScore: 0, maxScore: 30, bgClass: "bg-traffic-grey" },
  { label: "red", minScore: 30, maxScore: 50, bgClass: "bg-traffic-red" },
  { label: "amber", minScore: 50, maxScore: 70, bgClass: "bg-traffic-orange" },
  { label: "green", minScore: 70, maxScore: 100, bgClass: "bg-traffic-green" },
];

interface LiveImprovementDashboardProps {
  monthlyScore: any;
  className?: string;
}

export function LiveImprovementDashboard({
  monthlyScore,
  className,
}: LiveImprovementDashboardProps) {
  const meetingsInPeriod = getEffectiveMeetingsInPeriod(monthlyScore);
  const opportunities = useMemo(
    () => calculateImprovementOpportunities(
      monthlyScore,
      meetingsInPeriod,
      {
        tyfcbValue: monthlyScore.tyfcbValue,
        membershipFee: monthlyScore.membershipFee,
        currency: monthlyScore.currency,
      }
    ),
    [monthlyScore, meetingsInPeriod]
  );

  // Calculate total score and max possible
  const totalCurrentScore = monthlyScore.totalScore ?? 0;
  const maxPossibleScore = 100;
  const totalProgress = (totalCurrentScore / maxPossibleScore) * 100;

  if (opportunities.length === 0) {
    return (
      <Card className={cn("bg-status-success border-status-success-border", className)}>
        <CardHeader className="p-4 sm:p-6">
          <div className="flex flex-col sm:flex-row items-center gap-3 text-center sm:text-left">
            <div className="p-3 bg-status-success rounded-full">
              <Award className="h-6 w-6 sm:h-8 sm:w-8 text-status-success-text" />
            </div>
            <div>
              <CardTitle className="text-xl sm:text-2xl text-status-success-text">
                Perfect Score!
              </CardTitle>
              <p className="text-sm sm:text-base text-status-success-text mt-1">
                All metrics at maximum tier
              </p>
            </div>
          </div>
        </CardHeader>
        <CardContent className="p-4 sm:p-6 pt-0 sm:pt-0">
          <div className="flex items-center justify-center py-4 sm:py-8">
            <div className="text-center">
              <div className="text-5xl sm:text-6xl font-bold text-status-success-text">
                {totalCurrentScore}
              </div>
              <div className="text-base sm:text-lg text-status-success-text mt-1">
                / {maxPossibleScore} points
              </div>
            </div>
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className={cn("space-y-4 sm:space-y-6", className)}>
      {/* Overall Progress Header */}
      <Card>
        <CardHeader className="p-4 sm:p-6 pb-2 sm:pb-3">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="p-2 bg-status-info rounded-lg flex-shrink-0">
                <Target className="h-5 w-5 sm:h-6 sm:w-6 text-status-info-text" />
              </div>
              <div className="min-w-0">
                <CardTitle className="text-lg sm:text-xl">Improvement Opportunities</CardTitle>
                <p className="text-xs sm:text-sm text-muted-foreground mt-0.5">
                  {opportunities.length} metric{opportunities.length !== 1 ? "s" : ""} with room to grow
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 sm:block sm:text-right pl-11 sm:pl-0">
              <div className="text-2xl sm:text-3xl font-bold">{totalCurrentScore}</div>
              <div className="text-xs sm:text-sm text-muted-foreground">/ {maxPossibleScore} pts</div>
            </div>
          </div>
        </CardHeader>
        <CardContent className="p-4 sm:p-6 pt-2 sm:pt-0">
          <div className="space-y-2">
            <div className="flex justify-between text-xs sm:text-sm">
              <span className="text-muted-foreground">Overall Progress</span>
              <span className="font-medium">{totalProgress.toFixed(0)}%</span>
            </div>
            <TooltipProvider delayDuration={300}>
              <Tooltip>
                <TooltipTrigger asChild>
                  <div className="cursor-help">
                    <OverallSegmentedProgressBar currentScore={totalCurrentScore} />
                  </div>
                </TooltipTrigger>
                <TooltipContent>
                  {(() => {
                    const bandInfo = getTotalScoreBandInfo(totalCurrentScore);
                    return (
                      <div className="text-xs">
                        <p className="font-semibold mb-1">
                          Overall: {bandInfo.bandName} Band
                        </p>
                        <p className="text-muted-foreground">
                          Score: {totalCurrentScore} / {maxPossibleScore}
                        </p>
                        <p className="text-muted-foreground">
                          Range: {bandInfo.bandRange} points
                        </p>
                        {bandInfo.pointsToNext ? (
                          <p className="text-status-success-text mt-1">
                            🎯 {bandInfo.pointsToNext}
                          </p>
                        ) : (
                          <p className="text-status-success-text mt-1">
                            🏆 Top Tier Achieved!
                          </p>
                        )}
                      </div>
                    );
                  })()}
                </TooltipContent>
              </Tooltip>
            </TooltipProvider>
          </div>
        </CardContent>
      </Card>

      {/* Individual Metric Cards - responsive grid */}
      <div className="grid gap-3 sm:gap-4 grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {opportunities.map((opp) => (
          <MetricProgressCard
            key={opp.metricName}
            opportunity={opp}
            meetingsInPeriod={meetingsInPeriod}
          />
        ))}
      </div>
    </div>
  );
}

interface MetricProgressCardProps {
  opportunity: ImprovementOpportunity;
  meetingsInPeriod: number;
}

// Get background color class from tier color
function getTierBgColor(color: string): string {
  const colorLower = color?.toLowerCase() || "";
  if (colorLower.includes("green") || colorLower.includes("traffic-green") || colorLower.includes("#4caf50")) {
    return "bg-traffic-green";
  } else if (colorLower.includes("amber") || colorLower.includes("yellow") || colorLower.includes("traffic-orange") || colorLower.includes("#ff9800")) {
    return "bg-traffic-orange";
  } else if (colorLower.includes("red") || colorLower.includes("traffic-red") || colorLower.includes("#f44336")) {
    return "bg-traffic-red";
  }
  return "bg-traffic-grey";
}

interface StepRowProps {
  step: ThresholdStep;
  isPrimary: boolean;
}

function StepRow({ step, isPrimary }: StepRowProps) {
  return (
    <div
      data-testid="improvement-step-row"
      className={cn(
        "flex items-start gap-2 text-xs sm:text-sm p-2 rounded-lg",
        isPrimary ? "bg-muted/50" : "bg-muted/30",
      )}
    >
      <div
        className={cn(
          "flex-shrink-0 w-2.5 h-2.5 sm:w-3 sm:h-3 rounded-full mt-0.5",
          getTierBgColor(step.color),
        )}
      />
      <div className="flex-1 min-w-0">
        <p
          className={cn(
            "leading-tight",
            isPrimary ? "font-medium" : "text-muted-foreground",
          )}
        >
          {step.actionText}
        </p>
      </div>
      <span
        className={cn(
          "flex-shrink-0 font-semibold",
          isPrimary ? "text-status-success-text" : "text-muted-foreground",
        )}
      >
        +{step.pointsGain}
      </span>
    </div>
  );
}

export function MetricProgressCard({ opportunity, meetingsInPeriod }: MetricProgressCardProps) {
  const {
    metricLabel,
    metricName,
    currentValue,
    currentScore,
    maxScore,
    steps,
    totalPointsAvailable,
    allTiers,
    currentTierIndex,
  } = opportunity;

  // Format current value as a clear count/percentage. The per-rate values
  // are multiplied by the actual rolling-window meeting count (R15 MR-A) so
  // newly-inducted members see realistic absolute totals instead of the
  // tenured-member assumption of 26.
  const formatCurrentStatus = (value: number, metric: string): { value: string; label: string } => {
    switch (metric) {
      case "attendance":
        return { value: `${value.toFixed(0)}%`, label: "attendance" };
      case "one_to_one": {
        const total = Math.round(value * meetingsInPeriod);
        return { value: `${total}`, label: total === 1 ? "1-2-1" : "1-2-1s" };
      }
      case "ceu": {
        const total = Math.round(value * meetingsInPeriod);
        return { value: `${total}`, label: total === 1 ? "CEU" : "CEUs" };
      }
      case "referral": {
        const total = Math.round(value * meetingsInPeriod);
        return { value: `${total}`, label: total === 1 ? "referral" : "referrals" };
      }
      case "tyfcb":
        return { value: `${value >= 1 ? Math.round(value) : value.toFixed(1)}x`, label: "ratio" };
      case "visitor": {
        const count = Math.round(value);
        return { value: `${count}`, label: count === 1 ? "visitor" : "visitors" };
      }
      case "sponsor": {
        const count = Math.round(value);
        return { value: `${count}`, label: count === 1 ? "sponsor" : "sponsors" };
      }
      default:
        return { value: value.toFixed(0), label: "" };
    }
  };

  const currentStatus = formatCurrentStatus(currentValue, metricName);

  // Filter out 0-score tiers for the progress bar (only show tiers that give points)
  const scoringTiers = allTiers.filter(tier => tier.score > 0);

  // Adjust current tier index for the filtered tiers
  // Count how many 0-score tiers come before the current tier
  const zeroScoreTiersBeforeCurrent = allTiers
    .slice(0, currentTierIndex + 1)
    .filter(tier => tier.score === 0).length;
  const adjustedTierIndex = currentTierIndex - zeroScoreTiersBeforeCurrent;

  return (
    <Card className="overflow-hidden">
      <CardContent className="p-3 sm:p-4">
        {/* Header with metric name and available points */}
        <div className="flex items-start justify-between mb-2 sm:mb-3 gap-2">
          <div className="min-w-0 flex-1">
            <h3 className="font-semibold text-sm sm:text-base truncate">{metricLabel}</h3>
            <div className="flex flex-wrap items-baseline gap-1.5 mt-1">
              <span className="text-2xl sm:text-3xl font-bold">{currentStatus.value}</span>
              <span className="text-xs sm:text-sm text-muted-foreground">{currentStatus.label}</span>
            </div>
          </div>
          <div className="flex items-center gap-0.5 sm:gap-1 text-status-success-text bg-status-success px-1.5 sm:px-2 py-0.5 sm:py-1 rounded-full flex-shrink-0">
            <TrendingUp className="h-3 w-3 sm:h-3.5 sm:w-3.5" />
            <span className="text-[10px] sm:text-xs font-semibold">+{totalPointsAvailable}</span>
          </div>
        </div>

        {/* Segmented Tier Progress Bar */}
        <div className="mb-3 sm:mb-4">
          <div className="flex justify-between items-center text-[10px] sm:text-xs mb-1">
            <span className="text-muted-foreground">Tier Progress</span>
            <span className="font-medium">{currentScore} / {maxScore} pts</span>
          </div>
          <SegmentedProgressBar tiers={scoringTiers} currentTierIndex={adjustedTierIndex} currentScore={currentScore} />
        </div>

        {/* Next goals to achieve */}
        {steps.length > 0 && (
          <div className="space-y-1.5 sm:space-y-2">
            {steps.slice(0, 3).map((step, index) => (
              <StepRow key={index} step={step} isPrimary={index === 0} />
            ))}
            {steps.length > 3 && (
              <Collapsible className="space-y-1.5 sm:space-y-2">
                <CollapsibleContent className="space-y-1.5 sm:space-y-2">
                  {steps.slice(3).map((step, index) => (
                    <StepRow
                      key={index + 3}
                      step={step}
                      isPrimary={false}
                    />
                  ))}
                </CollapsibleContent>
                <CollapsibleTrigger
                  className="group flex items-center justify-center gap-1 w-full text-[10px] sm:text-xs text-muted-foreground hover:text-foreground transition-colors py-1"
                  data-testid="improvement-tiers-toggle"
                >
                  <ChevronDown className="h-3 w-3 sm:h-3.5 sm:w-3.5 transition-transform group-data-[state=open]:rotate-180" />
                  <span className="group-data-[state=open]:hidden">
                    View {steps.length - 3} more tier
                    {steps.length - 3 !== 1 ? "s" : ""}
                  </span>
                  <span className="group-data-[state=closed]:hidden">
                    Show less
                  </span>
                </CollapsibleTrigger>
              </Collapsible>
            )}

            {/* CEU earning methods link */}
            {metricName === "ceu" && (
              <CEUMethodsDialog>
                <button className="text-xs text-status-info-text hover:underline flex items-center gap-1 mt-2 w-full justify-center">
                  <BookOpen className="h-3 w-3" />
                  How to earn CEUs
                </button>
              </CEUMethodsDialog>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

interface SegmentedProgressBarProps {
  tiers: TierInfo[];
  currentTierIndex: number;
  currentScore: number;
}

function SegmentedProgressBar({ tiers, currentTierIndex, currentScore }: SegmentedProgressBarProps) {
  return (
    <div className="flex h-2.5 sm:h-3 rounded-full overflow-hidden gap-0.5">
      {tiers.map((tier, index) => {
        // Only show progress if score > 0
        const isAchieved = currentScore > 0 && index <= currentTierIndex;
        return (
          <div
            key={index}
            className={cn(
              "h-full flex-1 transition-all duration-300",
              index === 0 && "rounded-l-full",
              index === tiers.length - 1 && "rounded-r-full",
              isAchieved ? getTierBgColor(tier.color) : "bg-muted"
            )}
            title={`${tier.colorName} tier: ${tier.score} pts`}
          />
        );
      })}
    </div>
  );
}

interface OverallSegmentedProgressBarProps {
  currentScore: number;
}

function OverallSegmentedProgressBar({ currentScore }: OverallSegmentedProgressBarProps) {
  return (
    <div className="flex h-2.5 sm:h-3 rounded-full overflow-hidden gap-0.5">
      {OVERALL_SCORE_SEGMENTS.map((segment, index) => {
        const segmentWidth = segment.maxScore - segment.minScore;
        const segmentStart = segment.minScore;
        const segmentEnd = segment.maxScore;

        // Determine fill percentage for this segment
        let fillPercentage = 0;
        if (currentScore >= segmentEnd) {
          // Fully filled
          fillPercentage = 100;
        } else if (currentScore > segmentStart) {
          // Partially filled
          fillPercentage = ((currentScore - segmentStart) / segmentWidth) * 100;
        }
        // else: fillPercentage remains 0 (unfilled)

        const isFirst = index === 0;
        const isLast = index === OVERALL_SCORE_SEGMENTS.length - 1;

        return (
          <div
            key={segment.label}
            className={cn(
              "relative h-full flex-1 bg-muted overflow-hidden",
              isFirst && "rounded-l-full",
              isLast && "rounded-r-full"
            )}
            title={`${segment.label.charAt(0).toUpperCase() + segment.label.slice(1)} Band: ${segment.minScore}-${segment.maxScore === 100 ? "100" : segment.maxScore - 1} pts`}
          >
            <div
              className={cn("h-full transition-all duration-300", segment.bgClass)}
              style={{ width: `${fillPercentage}%` }}
            />
          </div>
        );
      })}
    </div>
  );
}

export default LiveImprovementDashboard;
