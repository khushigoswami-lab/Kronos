"use client";

import { cn } from "@/lib/utils";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";

interface EvolutionCellProps {
  score: number | null;
  color: string;
  month: string;
  className?: string;
}

export function EvolutionCell({ score, color, month, className }: EvolutionCellProps) {
  const hasScore = score !== null;

  // Format month for display (e.g., "2024-01" -> "Jan")
  const formatMonth = (monthStr: string) => {
    const [year, mo] = monthStr.split("-");
    const date = new Date(parseInt(year), parseInt(mo) - 1, 1);
    return date.toLocaleDateString("en-US", { month: "short" });
  };

  // Format month for tooltip (e.g., "2024-01" -> "January 2024")
  const formatMonthFull = (monthStr: string) => {
    const [year, mo] = monthStr.split("-");
    const date = new Date(parseInt(year), parseInt(mo) - 1, 1);
    return date.toLocaleDateString("en-US", { month: "long", year: "numeric" });
  };

  return (
    <TooltipProvider>
      <Tooltip>
        <TooltipTrigger asChild>
          <div
            className={cn(
              "flex items-center justify-center w-8 h-8 sm:w-10 sm:h-10 rounded text-[10px] sm:text-xs font-medium transition-transform duration-200 hover:scale-110 mx-auto",
              className
            )}
            style={{ backgroundColor: color }}
          >
            <span
              className={cn(
                "text-primary-foreground font-bold",
                !hasScore && "text-muted-foreground"
              )}
              style={{
                textShadow: hasScore ? "0 1px 2px rgba(0,0,0,0.3)" : "none",
              }}
            >
              {hasScore ? Math.round(score) : "—"}
            </span>
          </div>
        </TooltipTrigger>
        <TooltipContent>
          <div className="text-xs">
            <div className="font-medium">{formatMonthFull(month)}</div>
            {hasScore ? (
              <div>Score: {Math.round(score)}</div>
            ) : (
              <div className="text-muted-foreground">No data</div>
            )}
          </div>
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}

interface AverageCellProps {
  average: number | null;
  color: string;
  className?: string;
}

export function AverageCell({ average, color, className }: AverageCellProps) {
  const hasAverage = average !== null;

  return (
    <TooltipProvider>
      <Tooltip>
        <TooltipTrigger asChild>
          <div
            className={cn(
              "flex items-center justify-center w-10 h-8 sm:w-12 sm:h-10 rounded text-[10px] sm:text-xs font-bold transition-transform duration-200 hover:scale-105 mx-auto",
              className
            )}
            style={{ backgroundColor: color }}
          >
            <span
              className="text-primary-foreground"
              style={{
                textShadow: hasAverage ? "0 1px 2px rgba(0,0,0,0.3)" : "none",
              }}
            >
              {hasAverage ? Math.round(average) : "—"}
            </span>
          </div>
        </TooltipTrigger>
        <TooltipContent>
          <div className="text-xs">
            <div className="font-medium">Average Score</div>
            {hasAverage ? (
              <div>{Math.round(average)} points</div>
            ) : (
              <div className="text-muted-foreground">No data</div>
            )}
          </div>
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}
