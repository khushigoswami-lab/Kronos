"use client";

import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn } from "@/lib/utils";
import {
  type PeriodEntry,
  type PeriodKind,
  formatPeriodRange,
  buildPeriodEntries,
  buildTenurePeriodEntries,
  getBniTenureRange,
  addMonths,
} from "@/lib/utils/period-utils";

export type { PeriodEntry, PeriodKind };
export {
  formatPeriodRange,
  buildPeriodEntries,
  buildTenurePeriodEntries,
  getBniTenureRange,
  addMonths,
};

interface PeriodSelectorProps {
  entries: PeriodEntry[];
  /** end-month YYYY-MM of the currently selected entry. */
  value: string;
  onChange: (endMonth: string, kind: PeriodKind) => void;
  className?: string;
}

const KIND_STYLES: Record<PeriodKind, { label: string; pillClass: string }> = {
  past: { label: "Past", pillClass: "bg-muted text-muted-foreground" },
  current: { label: "In progress", pillClass: "bg-status-info text-status-info-text" },
  future: { label: "Projected", pillClass: "bg-muted text-muted-foreground border border-border" },
};

/**
 * R15 MR-D — 3-entry Past / Current / Future period browser. Symmetric: one
 * just-completed window, the in-progress window (default), and one projected
 * window ahead at current pace. Used on both /public scorecard and
 * /traffic-lights for consistency.
 */
export function PeriodSelector({ entries, value, onChange, className }: PeriodSelectorProps) {
  const handleChange = (endMonth: string) => {
    const entry = entries.find((e) => e.endMonth === endMonth);
    if (entry && !entry.disabled) onChange(endMonth, entry.kind);
  };

  return (
    <Select value={value} onValueChange={handleChange}>
      <SelectTrigger
        data-testid="period-selector-trigger"
        className={cn("w-full sm:w-[280px] bg-card border-border shadow-sm", className)}
        aria-label="Select scoring period"
      >
        <SelectValue placeholder="Select period">
          {(() => {
            const current = entries.find((e) => e.endMonth === value);
            if (!current) return null;
            const displayLabel = current.label ?? formatPeriodRange(current.endMonth);
            return (
              <span className="flex items-center gap-2 min-w-0">
                <span className="truncate">{displayLabel}</span>
                <span
                  className={cn(
                    "hidden sm:inline-flex rounded-full px-2 py-0.5 text-[10px] font-medium uppercase tracking-wide shrink-0",
                    KIND_STYLES[current.kind].pillClass,
                  )}
                >
                  {KIND_STYLES[current.kind].label}
                </span>
              </span>
            );
          })()}
        </SelectValue>
      </SelectTrigger>
      <SelectContent>
        {entries.map((e) => (
          <SelectItem
            key={e.endMonth}
            value={e.endMonth}
            disabled={e.disabled}
            data-testid={`period-selector-item-${e.kind}`}
            className={cn(
              e.kind === "current" && "font-semibold",
              e.kind === "future" && "italic",
            )}
          >
            <span className="flex w-full items-center justify-between gap-3">
              <span>{e.label ?? formatPeriodRange(e.endMonth)}</span>
              <span
                className={cn(
                  "rounded-full px-2 py-0.5 text-[10px] font-medium uppercase tracking-wide flex-shrink-0",
                  KIND_STYLES[e.kind].pillClass,
                )}
              >
                {KIND_STYLES[e.kind].label}
              </span>
            </span>
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

export default PeriodSelector;

