"use client";

import { cn } from "@/lib/utils";
import { ColorBadge } from "./ColorBadge";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";

interface ScoreCellProps {
  score: number;
  maxScore: number;
  rawValue: number;
  color: string;
  formatRawValue?: (value: number) => string;
  showRaw?: boolean;
  className?: string;
  size?: "sm" | "md" | "lg";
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
}: ScoreCellProps) {
  const isGreyState = color === "#9e9e9e";

  if (isGreyState) {
    return (
      <div className={cn("flex flex-col items-center gap-0.5", className)}>
        {showRaw && (
          <span className="text-xs text-gray-400">N/A</span>
        )}
        <ColorBadge score={0} color={color} size={size} />
      </div>
    );
  }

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
          <p className="font-medium">
            Score: {score} / {maxScore}
          </p>
          <p className="text-xs text-gray-400">
            Raw value: {formatRawValue(rawValue)}
          </p>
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
