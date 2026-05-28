"use client";

import { cn } from "@/lib/utils";
import { ColorBadge } from "./ColorBadge";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { Threshold } from "@/lib/validations/scoring-rules";
import { getThresholdInfo, getAllRemainingThresholds } from "@/lib/utils/threshold-helpers";
import { getEffectiveMeetingsInPeriod } from "@/lib/utils/improvement-calculator";

interface ScoreCellProps {
  score: number;
  maxScore: number;
  rawValue: number;
  color: string;
  formatRawValue?: (value: number) => string;
  showRaw?: boolean;
  className?: string;
  size?: "sm" | "md" | "lg";
  thresholds?: Threshold[];
  metricLabel?: string;
  // R15 MR-A: actual rolling-window meeting count for tenure-aware actionable
  // text. Null/missing -> falls back to 26 via getEffectiveMeetingsInPeriod.
  meetingsInPeriod?: number | null;
  // TYFCB enrichment data for showing currency amounts
  tyfcbValue?: number;
  membershipFee?: number;
  currency?: string;
}

export function ScoreCell({
  score,
  maxScore,
  rawValue,
  color,
  formatRawValue = defaultFormat,
  showRaw = true,
  className,
  size = "md",
  thresholds,
  metricLabel,
  meetingsInPeriod,
  tyfcbValue,
  membershipFee,
  currency,
}: ScoreCellProps) {
  const isGreyState = color === "#9e9e9e" || color === "var(--traffic-grey)";
  const effectiveMeetings = getEffectiveMeetingsInPeriod({ meetingsInPeriod });

  // Calculate threshold information if thresholds are provided
  const thresholdInfo = thresholds
    ? getThresholdInfo(rawValue, score, maxScore, thresholds, formatRawValue, effectiveMeetings, metricLabel)
    : null;

  // Get all remaining thresholds for showing complete improvement path
  const allRemainingSteps = metricLabel && thresholds
    ? getAllRemainingThresholds(metricLabel, rawValue, score, thresholds, effectiveMeetings, 10, {
        tyfcbValue,
        membershipFee,
        currency,
      })
    : [];

  return (
    <TooltipProvider delayDuration={300}>
      <Tooltip>
        <TooltipTrigger asChild>
          <div className={cn("flex flex-col items-center gap-0.5 cursor-help", className)}>
            {showRaw && (
              <span className={cn(
                "text-xs tabular-nums",
                isGreyState ? "text-muted-foreground" : "text-muted-foreground"
              )}>
                {formatRawValue(rawValue)}
              </span>
            )}
            <ColorBadge score={isGreyState ? 0 : score} color={color} size={size} />
          </div>
        </TooltipTrigger>
        <TooltipContent className="max-w-xs">
          <div className="text-xs space-y-2">
            {/* Current tier info */}
            {metricLabel && thresholdInfo && (
              <p className="font-semibold">
                {metricLabel}: {thresholdInfo.currentBand} Band
              </p>
            )}
            <p className="text-muted-foreground">
              Score: {score} / {maxScore}
            </p>

            {/* Show all remaining tiers */}
            {allRemainingSteps.length > 0 && (
              <div className="border-t pt-2 mt-2 max-h-48 overflow-y-auto">
                <p className="font-medium mb-1.5 text-status-success-text">
                  🎯 Improvement Opportunities:
                </p>
                <ul className="space-y-1">
                  {allRemainingSteps.map((step, index) => (
                    <li key={index} className="text-xs">
                      • {step.message} <span className="text-status-success-text font-medium">+{step.pointsGain}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {/* CEU earning methods hint */}
            {metricLabel === "CEUs" && allRemainingSteps.length > 0 && (
              <p className="text-xs text-status-info-text mt-1 italic">
                Tip: Multiple ways to earn CEUs
              </p>
            )}

            {/* Achievement message if at max */}
            {thresholdInfo && thresholdInfo.isMaxTier && (
              <p className="text-status-success-text mt-1">
                🏆 Top Tier Achieved!
              </p>
            )}

            {/* No data fallback - only show if no thresholds available */}
            {!thresholdInfo && allRemainingSteps.length === 0 && (
              <div className="space-y-2">
                <p className="font-semibold text-muted-foreground">No Data Available</p>
                <p className="text-muted-foreground">
                  This member has no recorded activity for this metric in the selected period.
                </p>
              </div>
            )}
          </div>
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}

function defaultFormat(value: number): string {
  if (Number.isInteger(value)) {
    return value.toString();
  }
  return value.toFixed(2);
}

// Pre-configured format functions for common metric types
export const formatters = {
  percentage: (value: number) => `${value.toFixed(1)}%`,
  perWeek: (value: number) => value.toFixed(2),
  ratio: (value: number) => {
    // Format large numbers with commas for readability
    const formatted = value >= 100
      ? Math.round(value).toLocaleString()
      : value.toFixed(1);
    return `${formatted}x`;
  },
  count: (value: number) => value.toLocaleString(),
};

export default ScoreCell;
