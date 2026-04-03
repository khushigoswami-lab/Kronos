"use client";

import { cn } from "@/lib/utils";

interface ColorBadgeProps {
  score: number;
  color: string;
  size?: "sm" | "md" | "lg";
  className?: string;
  statusLabel?: string; // Accessibility: describes the status for screen readers
}

// Traffic light colors that need white text (dark backgrounds)
const DARK_BG_COLORS = [
  "#4caf50", "#ff9800", "#f44336", "#9e9e9e",
  "var(--traffic-green)", "var(--traffic-orange)", "var(--traffic-red)", "var(--traffic-grey)",
];

// Yellow/light colors that need dark text
const LIGHT_BG_COLORS = [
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

  // Determine text color — white for most traffic light colors, dark for yellow
  const isLight = LIGHT_BG_COLORS.some(c => color.includes(c)) || isLightHex(color);
  const textColor = isLight ? "text-black" : "text-white";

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

function isLightHex(color: string): boolean {
  // Only parse actual hex colors
  if (!color.startsWith("#")) return false;
  const hex = color.replace("#", "");
  if (hex.length < 6) return false;
  const r = parseInt(hex.substring(0, 2), 16);
  const g = parseInt(hex.substring(2, 4), 16);
  const b = parseInt(hex.substring(4, 6), 16);
  if (isNaN(r) || isNaN(g) || isNaN(b)) return false;
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance > 0.5;
}

export default ColorBadge;
