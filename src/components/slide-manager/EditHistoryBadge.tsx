"use client";

/**
 * R11 / M34 — refined-minimalism inline meta chip showing the slide row's
 * last edit + last editor on /slide-manager.
 *
 * NOT a boxed badge — the row already has type chip + Custom badge +
 * Content-set badge + slide-position label. Adding another bg/border chip
 * would compete visually. Instead we render plain muted text with a small
 * Clock icon, sized to match the existing slide-position label
 * (text-[11px], min-w-[5.5rem]) so async updatedAt loads don't reflow the
 * row's neighbours.
 *
 * Empty / degrade rules:
 *   - updatedAt missing  → return null (whole badge hidden).
 *   - updatedBy missing  → drop dot + name; show "<relative>" only.
 *   - both present       → "<relative> · <name>".
 *
 * Layout slot lives in slide-manager/page.tsx between the slide-position
 * label (~line 240) and the action cluster.
 *
 * UX spec locked in docs/plans/2026-05-07-ppt-round11-fixes.md §M34
 * "Visual / UX design".
 */

import { Clock } from "lucide-react";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

export interface EditHistoryBadgeProps {
  /** ISO timestamp string or null. null hides the badge entirely. */
  updatedAt: string | null | undefined;
  /** Display name of the last editor. null = drop "by <name>" portion. */
  updatedBy: string | null | undefined;
  /** Optional className passthrough for layout-slot tweaks. */
  className?: string;
}

/**
 * Pure relative-time formatter. Avoids the date-fns dependency surface for
 * such a small need + makes the badge testable without mocking the clock.
 *
 * Rules (matching what users in /slide-manager actually scan for):
 *   < 60s    → "just now"
 *   < 60m    → "Nm ago"
 *   < 24h    → "Nh ago"
 *   < 7d     → "Nd ago"
 *   else     → "Mon D, YYYY"
 *
 * Negative deltas (clock skew → updatedAt in the future) collapse to
 * "just now" so the UI stays sensible.
 */
export function formatRelative(date: Date, now: Date = new Date()): string {
  const diffMs = now.getTime() - date.getTime();
  if (diffMs < 60_000) return "just now"; // includes negative skew
  const diffMin = Math.floor(diffMs / 60_000);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffH = Math.floor(diffMin / 60);
  if (diffH < 24) return `${diffH}h ago`;
  const diffD = Math.floor(diffH / 24);
  if (diffD < 7) return `${diffD}d ago`;
  return date.toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

export function EditHistoryBadge({
  updatedAt,
  updatedBy,
  className,
}: EditHistoryBadgeProps) {
  if (!updatedAt) return null;

  const date = new Date(updatedAt);
  if (Number.isNaN(date.getTime())) return null;

  const relative = formatRelative(date);
  // Render the tooltip in the user's local clock format — admins live in
  // IST and were squinting at the UTC ISO string. `toLocaleString()` with
  // explicit options stays stable regardless of locale defaults.
  const absoluteLocal = date.toLocaleString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    second: "2-digit",
    hour12: true,
    timeZoneName: "short",
  });
  const trimmedName = (updatedBy ?? "").trim();
  const hasName = trimmedName.length > 0;

  // Tooltip content combines absolute local timestamp + full name.
  // Side="left" keeps the tooltip from overlapping the action cluster.
  const tooltipText = hasName
    ? `${absoluteLocal} · ${trimmedName}`
    : absoluteLocal;

  return (
    <Tooltip delayDuration={200}>
      <TooltipTrigger asChild>
        <span
          // Hidden on <sm: pencil + Move + toggle already crowd small
          // screens; the absolute timestamp + name remain available via
          // the slide content panel if needed.
          // min-w stabilises layout when updatedAt arrives async.
          className={cn(
            "hidden sm:inline-flex items-center gap-1 shrink-0 text-[11px] tabular-nums min-w-[5.5rem] max-w-full justify-end",
            "text-slate-600 dark:text-zinc-500 hover:text-slate-900 dark:hover:text-zinc-300",
            "transition-colors duration-200",
            className,
          )}
          aria-label={`Last edited ${relative}${hasName ? ` by ${trimmedName}` : ""}`}
          title={tooltipText}
        >
          <Clock className="h-3 w-3 shrink-0" aria-hidden="true" />
          <span className="truncate min-w-0">{relative}</span>
          {hasName && (
            <>
              <span aria-hidden="true" className="text-slate-400 dark:text-zinc-600 shrink-0">
                ·
              </span>
              <span className="text-slate-500 dark:text-zinc-400 truncate min-w-0 max-w-[7rem]">
                {trimmedName}
              </span>
            </>
          )}
        </span>
      </TooltipTrigger>
      <TooltipContent side="left">{tooltipText}</TooltipContent>
    </Tooltip>
  );
}
