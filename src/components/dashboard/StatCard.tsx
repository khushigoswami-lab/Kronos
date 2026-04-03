"use client";

import { Card, CardContent } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { COLOR_STATUS_HEX } from "@/lib/constants/colors";

interface StatCardProps {
  title: string;
  value: string | number;
  subtitle?: string;
  trend?: {
    value: number;
    direction: "up" | "down" | "stable";
  };
  color?: string;
  icon?: React.ReactNode;
  className?: string;
  onClick?: () => void;
}

export function StatCard({
  title,
  value,
  subtitle,
  trend,
  color,
  icon,
  className,
  onClick,
}: StatCardProps) {
  return (
    <Card
      className={cn(
        "transition-shadow duration-150",
        onClick && "cursor-pointer hover:shadow-md",
        className
      )}
      onClick={onClick}
    >
      <CardContent className="py-3 sm:py-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex-1 min-w-0">
            <p className="text-xs font-medium text-muted-foreground truncate">{title}</p>
            <div className="flex items-baseline gap-1 sm:gap-2 mt-0.5 flex-wrap">
              <span
                className="text-lg sm:text-xl font-bold"
                style={color ? { color } : undefined}
              >
                {value}
              </span>
              {subtitle && (
                <span className="text-xs text-muted-foreground whitespace-nowrap">{subtitle}</span>
              )}
              {trend && (
                <span
                  className={cn(
                    "text-xs font-medium flex items-center whitespace-nowrap",
                    trend.direction === "up" && "text-status-success-text",
                    trend.direction === "down" && "text-status-error-text",
                    trend.direction === "stable" && "text-muted-foreground"
                  )}
                >
                  {trend.direction === "up" && "↑"}
                  {trend.direction === "down" && "↓"}
                  {trend.direction === "stable" && "→"}
                  {trend.value > 0 ? "+" : ""}
                  {trend.value.toFixed(1)}
                </span>
              )}
            </div>
          </div>
          {icon && (
            <div
              className="p-1.5 sm:p-2 rounded-lg flex-shrink-0"
              style={color ? { backgroundColor: `${color}20` } : undefined}
            >
              {icon}
            </div>
          )}
        </div>
      </CardContent>
    </Card>
  );
}

interface ColorStatCardProps {
  color: "green" | "amber" | "red" | "grey";
  count: number;
  total: number;
  onClick?: () => void;
}

const colorConfig = {
  green: { hex: COLOR_STATUS_HEX.green, label: "Green" },
  amber: { hex: COLOR_STATUS_HEX.amber, label: "Amber" },
  red: { hex: COLOR_STATUS_HEX.red, label: "Red" },
  grey: { hex: COLOR_STATUS_HEX.grey, label: "Grey" },
};

export function ColorStatCard({ color, count, total, onClick }: ColorStatCardProps) {
  const config = colorConfig[color];
  const percentage = total > 0 ? Math.round((count / total) * 100) : 0;

  return (
    <Card
      className={cn(
        "transition-all duration-150",
        onClick && "cursor-pointer hover:shadow-md hover:scale-105"
      )}
      onClick={onClick}
    >
      <CardContent className="py-3 sm:py-4">
        <div className="flex items-center gap-2 sm:gap-3">
          <div
            className="w-2 sm:w-3 h-8 sm:h-10 rounded flex-shrink-0"
            style={{ backgroundColor: config.hex }}
          />
          <div className="min-w-0 flex-1">
            <p className="text-lg sm:text-xl font-bold">{count}</p>
            <p className="text-xs text-muted-foreground truncate">
              {config.label} ({percentage}%)
            </p>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
