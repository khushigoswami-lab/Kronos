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
import { getThresholdInfo } from "@/lib/utils/threshold-helpers";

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
}: ScoreCellProps) {
  const isGreyState = color === "#9e9e9e";

  if (isGreyState) {
    return (
      <div className={cn("flex flex-col items-center gap-0.5", className)}>
        {showRaw && (
          <span className="text-xs text-gray-400 tabular-nums">
            {formatRawValue(rawValue)}
          </span>
        )}
        <ColorBadge score={0} color={color} size={size} />
      </div>
    );
  }

  // Calculate threshold information if thresholds are provided
  const thresholdInfo = thresholds
    ? getThresholdInfo(rawValue, score, maxScore, thresholds, formatRawValue, metricLabel)
    : null;

  return (
    <TooltipProvider delayDuration={300}>
      <Tooltip>
        <TooltipTrigger asChild>
          <div className={cn("flex flex-col items-center gap-0.5 cursor-help", className)}>
            {showRaw && (
              <span className="text-xs text-gray-500 tabular-nums">
                {formatRawValue(rawValue)}
              </span>
            )}
            <ColorBadge score={score} color={color} size={size} />
          </div>
        </TooltipTrigger>
        <TooltipContent>
          {metricLabel && thresholdInfo && (
            <p className="font-semibold text-sm mb-1">
              {metricLabel}: {thresholdInfo.currentBand} Band
            </p>
          )}
          <p className="font-medium">
            Score: {score} / {maxScore}
          </p>
          <p className="text-xs text-gray-400">
            Raw value: {formatRawValue(rawValue)}
          </p>
          {thresholdInfo && !thresholdInfo.isMaxTier && thresholdInfo.nextThreshold && (
            <p className="text-xs text-green-400 mt-1.5 flex items-center gap-1">
              <span>🎯</span>
              <span>{thresholdInfo.nextThreshold}</span>
            </p>
          )}
          {thresholdInfo && thresholdInfo.isMaxTier && (
            <p className="text-xs text-green-400 mt-1.5 flex items-center gap-1">
              <span>🏆</span>
              <span>Top Tier Achieved!</span>
            </p>
          )}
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
