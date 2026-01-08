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
      <CardContent className="pt-6">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-sm font-medium text-muted-foreground">{title}</p>
            <div className="flex items-baseline gap-2 mt-1">
              <span
                className="text-2xl font-bold"
                style={color ? { color } : undefined}
              >
                {value}
              </span>
              {trend && (
                <span
                  className={cn(
                    "text-sm font-medium flex items-center",
                    trend.direction === "up" && "text-green-600",
                    trend.direction === "down" && "text-red-600",
                    trend.direction === "stable" && "text-gray-500"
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
            {subtitle && (
              <p className="text-xs text-muted-foreground mt-1">{subtitle}</p>
            )}
          </div>
          {icon && (
            <div
              className="p-3 rounded-lg"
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
      <CardContent className="pt-4 pb-4">
        <div className="flex items-center gap-3">
          <div
            className="w-4 h-12 rounded"
            style={{ backgroundColor: config.hex }}
          />
          <div>
            <p className="text-2xl font-bold">{count}</p>
            <p className="text-xs text-muted-foreground">
              {config.label} ({percentage}%)
            </p>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
