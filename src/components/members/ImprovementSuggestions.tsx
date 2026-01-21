"use client";

import { useMemo } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Lightbulb, TrendingUp, Award, ArrowRight, CheckCircle2, ChevronRight, BookOpen } from "lucide-react";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import {
  CEU_QUICK_WINS,
  CEU_MEDIUM_EFFORT,
  CEU_HIGH_EFFORT,
} from "@/lib/constants/ceu-methods";
import {
  calculateImprovementOpportunities,
  type ImprovementOpportunity,
} from "@/lib/utils/improvement-calculator";
import { cn } from "@/lib/utils";

interface ImprovementSuggestionsProps {
  monthlyScore: any; // MonthlyScore from prisma
  compact?: boolean;
  className?: string;
}

export function ImprovementSuggestions({
  monthlyScore,
  compact = false,
  className,
}: ImprovementSuggestionsProps) {
  const opportunities = useMemo(
    () => calculateImprovementOpportunities(
      monthlyScore,
      26, // weeks in period
      {
        tyfcbValue: monthlyScore.tyfcbValue,
        membershipFee: monthlyScore.membershipFee,
        currency: monthlyScore.currency,
      }
    ),
    [monthlyScore]
  );

  if (opportunities.length === 0) {
    return (
      <Card className={className}>
        <CardHeader>
          <div className="flex items-center gap-3">
            <div className="p-2 bg-green-100 dark:bg-green-900 rounded-lg">
              <Award className="h-5 w-5 text-green-600 dark:text-green-400" />
            </div>
            <CardTitle className="text-lg">Excellent Performance!</CardTitle>
          </div>
        </CardHeader>
        <CardContent>
          <p className="text-sm text-muted-foreground">
            All metrics are at maximum tier. Keep up the great work!
          </p>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card className={className}>
      <CardHeader>
        <div className="flex items-center gap-3">
          <div className="p-2 bg-blue-100 dark:bg-blue-900 rounded-lg">
            <Lightbulb className="h-5 w-5 text-blue-600 dark:text-blue-400" />
          </div>
          <div className="flex-1">
            <CardTitle className="text-lg">Improvement Opportunities</CardTitle>
            <p className="text-sm text-muted-foreground mt-1">
              Follow these steps to maximize your score
            </p>
          </div>
        </div>
      </CardHeader>
      <CardContent>
        <div className="space-y-6">
          {opportunities.map((opp) => (
            <MetricImprovementCard key={opp.metricName} opportunity={opp} compact={compact} />
          ))}
        </div>
      </CardContent>
    </Card>
  );
}

interface MetricImprovementCardProps {
  opportunity: ImprovementOpportunity;
  compact?: boolean;
}

function MetricImprovementCard({ opportunity, compact }: MetricImprovementCardProps) {
  const {
    metricLabel,
    currentValue,
    currentScore,
    maxScore,
    steps,
    totalPointsAvailable,
    currentColor,
  } = opportunity;

  // Format current value for display
  const formatCurrentValue = (value: number, metricName: string): string => {
    switch (metricName) {
      case "attendance":
        return `${value.toFixed(0)}%`;
      case "one_to_one":
      case "ceu":
      case "referral":
        return `${value.toFixed(2)}/week`;
      case "tyfcb":
        return `${value >= 100 ? Math.round(value) : value.toFixed(0)}x`;
      case "visitor":
        return `${Math.round(value)} ${Math.round(value) === 1 ? "visitor" : "visitors"}`;
      case "sponsor":
        return `${Math.round(value)} ${Math.round(value) === 1 ? "sponsor" : "sponsors"}`;
      default:
        return value.toFixed(2);
    }
  };

  const currentValueDisplay = formatCurrentValue(currentValue, opportunity.metricName);

  return (
    <div className="border rounded-lg p-4 bg-card">
      {/* Header */}
      <div className="flex items-start justify-between mb-3">
        <div className="flex-1">
          <div className="flex items-center gap-2 mb-1">
            <h4 className="font-semibold text-base">{metricLabel}</h4>
            <Badge
              variant="outline"
              className="text-xs"
              style={{
                borderColor: currentColor,
                color: currentColor,
              }}
            >
              {currentScore}/{maxScore} pts
            </Badge>
          </div>
          <p className="text-sm text-muted-foreground">
            Currently: {currentValueDisplay}
          </p>
        </div>
        <div className="flex items-center gap-1 text-green-600 dark:text-green-400 font-semibold">
          <TrendingUp className="h-4 w-4" />
          <span className="text-sm">+{totalPointsAvailable} pts</span>
        </div>
      </div>

      {/* Progress bar */}
      <div className="mb-3">
        <div className="h-2 bg-muted rounded-full overflow-hidden">
          <div
            className="h-full bg-primary transition-all"
            style={{
              width: `${(currentScore / maxScore) * 100}%`,
            }}
          />
        </div>
      </div>

      {/* Steps */}
      <div className="space-y-2">
        {steps.map((step, index) => {
          const isLast = index === steps.length - 1;
          return (
            <div
              key={index}
              className={cn(
                "flex items-center gap-2 text-sm",
                compact ? "text-xs" : ""
              )}
            >
              <div className="flex-shrink-0 w-6 h-6 rounded-full bg-primary/10 flex items-center justify-center text-xs font-medium text-primary">
                {index + 1}
              </div>
              <ArrowRight className="h-3 w-3 text-muted-foreground flex-shrink-0" />
              <span className="font-medium min-w-0 flex-1">
                {step.actionText}
              </span>
              <span className="text-green-600 dark:text-green-400 font-medium flex-shrink-0">
                +{step.pointsGain} pts
              </span>
              {isLast && (
                <CheckCircle2 className="h-4 w-4 text-green-600 dark:text-green-400 flex-shrink-0" />
              )}
            </div>
          );
        })}
      </div>

      {/* CEU Earning Methods - Collapsible Section */}
      {opportunity.metricName === "ceu" && (
        <Collapsible className="mt-4 pt-3 border-t">
          <CollapsibleTrigger className="flex items-center gap-2 text-sm text-blue-600 dark:text-blue-400 hover:text-blue-800 dark:hover:text-blue-300 w-full group">
            <ChevronRight className="h-4 w-4 transition-transform group-data-[state=open]:rotate-90" />
            <BookOpen className="h-4 w-4" />
            <span>How to earn CEUs (8 methods)</span>
          </CollapsibleTrigger>
          <CollapsibleContent className="mt-3">
            <div className="grid gap-4 sm:grid-cols-2">
              {/* Quick Wins */}
              <div className="space-y-2">
                <h5 className="text-xs font-semibold text-green-600 dark:text-green-400 uppercase tracking-wide">
                  Quick Wins
                </h5>
                {CEU_QUICK_WINS.map((method) => (
                  <div
                    key={method.id}
                    className="flex items-center justify-between text-sm bg-green-50 dark:bg-green-950/50 rounded-md px-2 py-1.5"
                  >
                    <span className="truncate">{method.name}</span>
                    <Badge variant="secondary" className="ml-2 bg-green-100 text-green-700 dark:bg-green-900 dark:text-green-300">
                      {method.points} pt{method.points !== 1 ? "s" : ""}
                    </Badge>
                  </div>
                ))}
              </div>

              {/* More Options */}
              <div className="space-y-2">
                <h5 className="text-xs font-semibold text-amber-600 dark:text-amber-400 uppercase tracking-wide">
                  More Options
                </h5>
                {[...CEU_MEDIUM_EFFORT, ...CEU_HIGH_EFFORT].map((method) => (
                  <div
                    key={method.id}
                    className="flex items-center justify-between text-sm bg-amber-50 dark:bg-amber-950/50 rounded-md px-2 py-1.5"
                  >
                    <span className="truncate">{method.name}</span>
                    <Badge variant="secondary" className="ml-2 bg-amber-100 text-amber-700 dark:bg-amber-900 dark:text-amber-300">
                      {method.points} pt{method.points !== 1 ? "s" : ""}
                    </Badge>
                  </div>
                ))}
              </div>
            </div>
            <p className="text-xs text-muted-foreground mt-3 text-center">
              CEU points are automatically tracked when reported to BNI Connect
            </p>
          </CollapsibleContent>
        </Collapsible>
      )}
    </div>
  );
}

export default ImprovementSuggestions;
