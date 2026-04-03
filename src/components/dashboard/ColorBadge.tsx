"use client";

import { cn } from "@/lib/utils";

interface ColorBadgeProps {
  score: number;
  color: string;
  size?: "sm" | "md" | "lg";
  className?: string;
  statusLabel?: string; // Accessibility: describes the status for screen readers
}

export function ColorBadge({
  score,
  color,
  size = "md",
  className,
  statusLabel,
}: ColorBadgeProps) {
  const sizeClasses = {
    sm: "min-w-[28px] h-5 text-xs",
    md: "min-w-[36px] h-6 text-sm",
    lg: "min-w-[44px] h-7 text-base",
  };

  // Determine text color based on background brightness
  const isLightBackground = isLightColor(color);
  const textColor = isLightBackground ? "text-foreground" : "text-primary-foreground";

  return (
    <span
      className={cn(
        "inline-flex items-center justify-center rounded-md font-semibold px-1.5 shadow-sm",
        sizeClasses[size],
        textColor,
        className
      )}
      style={{ backgroundColor: color }}
      aria-label={statusLabel ? `Score: ${score}, Status: ${statusLabel}` : `Score: ${score}`}
      role="img"
    >
      {score}
      {statusLabel && (
        <span className="sr-only"> ({statusLabel})</span>
      )}
    </span>
  );
}

function isLightColor(hexColor: string): boolean {
  // Convert hex to RGB
  const hex = hexColor.replace("#", "");
  const r = parseInt(hex.substring(0, 2), 16);
  const g = parseInt(hex.substring(2, 4), 16);
  const b = parseInt(hex.substring(4, 6), 16);

  // Calculate relative luminance
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;

  return luminance > 0.5;
}

export default ColorBadge;
