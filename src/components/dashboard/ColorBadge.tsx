"use client";

import { cn } from "@/lib/utils";

interface ColorBadgeProps {
  score: number;
  color: string;
  size?: "sm" | "md" | "lg";
  className?: string;
  statusLabel?: string;
}

// All known traffic light colors — always use white text on these
const WHITE_TEXT_COLORS = [
  // Hex values (come from API/DB data)
  "#4caf50", "#ff9800", "#f44336", "#9e9e9e",
  // CSS variable values (come from local color maps)
  "var(--traffic-green)", "var(--traffic-orange)", "var(--traffic-red)", "var(--traffic-grey)",
];

// Yellow needs black text
const BLACK_TEXT_COLORS = [
  "#ffeb3b",
  "var(--traffic-yellow)",
];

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

  // Check if it's a known yellow/light color first
  const isBlackText = BLACK_TEXT_COLORS.some(c => color.includes(c));
  // Everything else (all traffic light colors) gets white text
  const textColor = isBlackText ? "text-black" : "text-white";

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

export default ColorBadge;
