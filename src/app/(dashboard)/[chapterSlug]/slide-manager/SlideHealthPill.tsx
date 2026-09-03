"use client";

import { AlertTriangle, GitMerge, Info, Link2Off, UserX, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import type { SlideHealthStatus } from "@/lib/ppt/slide-health";

interface PillConfig {
  label: string;
  icon: LucideIcon;
  classes: string;
}

const STATUS_CONFIG: Record<Exclude<SlideHealthStatus, "OK">, PillConfig> = {
  UNMAPPED: {
    label: "Unmapped",
    icon: Link2Off,
    classes: "text-amber-600 bg-amber-500/10 dark:text-amber-400",
  },
  EMPTY_ROLE: {
    label: "Empty role",
    icon: UserX,
    classes: "text-amber-600 bg-amber-500/10 dark:text-amber-400",
  },
  NO_DATA: {
    label: "No data",
    icon: Info,
    classes: "text-slate-600 bg-slate-500/10 dark:text-slate-400",
  },
  CONFLICT: {
    label: "Conflict",
    icon: GitMerge,
    classes: "text-red-600 bg-red-500/10 dark:text-red-400",
  },
  INVALID_MAPPING: {
    label: "Invalid",
    icon: AlertTriangle,
    classes: "text-red-600 bg-red-500/10 dark:text-red-400",
  },
};

interface SlideHealthPillProps {
  status: SlideHealthStatus;
  issue?: string;
  className?: string;
}

export function SlideHealthPill({ status, issue, className }: SlideHealthPillProps) {
  if (status === "OK") return null;

  const config = STATUS_CONFIG[status];
  const Icon = config.icon;
  const ariaLabel = issue ? `${config.label}: ${issue}` : config.label;

  return (
    <span
      className={cn(
        "h-6 px-2 rounded-full text-xs font-medium inline-flex items-center gap-1.5 transition-colors duration-200",
        config.classes,
        className
      )}
      aria-label={ariaLabel}
      title={issue}
    >
      <Icon className="h-3 w-3" aria-hidden="true" />
      <span>{config.label}</span>
    </span>
  );
}
