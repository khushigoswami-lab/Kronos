"use client";

import { cn } from "@/lib/utils";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";

type TrendType = "improving" | "declining" | "stable";

interface TrendIndicatorProps {
  trend: TrendType;
  change?: number | null;
  firstHalfAvg?: number | null;
  secondHalfAvg?: number | null;
  className?: string;
}

const trendConfig: Record<TrendType, { icon: string; label: string; color: string }> = {
  improving: {
    icon: "↑",
    label: "Improving",
    color: "text-status-success-text bg-status-success",
  },
  declining: {
    icon: "↓",
    label: "Declining",
    color: "text-status-error-text bg-status-error",
  },
  stable: {
    icon: "→",
    label: "Stable",
    color: "text-muted-foreground bg-muted",
  },
};

export function TrendIndicator({
  trend,
  change,
  firstHalfAvg,
  secondHalfAvg,
  className,
}: TrendIndicatorProps) {
  const config = trendConfig[trend];

  const tooltipContent = (
    <div className="text-xs space-y-1">
      <div className="font-medium">{config.label}</div>
      {firstHalfAvg !== null && firstHalfAvg !== undefined && (
        <div>First half avg: {firstHalfAvg.toFixed(1)}</div>
      )}
      {secondHalfAvg !== null && secondHalfAvg !== undefined && (
        <div>Second half avg: {secondHalfAvg.toFixed(1)}</div>
      )}
      {change !== null && change !== undefined && (
        <div>
          Change: {change > 0 ? "+" : ""}
          {change.toFixed(1)} points
        </div>
      )}
    </div>
  );

  return (
    <TooltipProvider>
      <Tooltip>
        <TooltipTrigger asChild>
          <span
            className={cn(
              "flex items-center justify-center w-5 h-5 sm:w-6 sm:h-6 rounded text-xs sm:text-sm font-medium mx-auto",
              config.color,
              className
            )}
          >
            {config.icon}
          </span>
        </TooltipTrigger>
        <TooltipContent>{tooltipContent}</TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}
