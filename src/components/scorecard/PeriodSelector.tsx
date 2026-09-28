"use client";

import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn } from "@/lib/utils";

export type PeriodKind = "past" | "current" | "future";

export interface PeriodEntry {
  /** End-month of the rolling 6-month window, YYYY-MM. */
  endMonth: string;
  kind: PeriodKind;
  /** True if this entry should be disabled in the dropdown (e.g. no data). */
  disabled?: boolean;
}

interface PeriodSelectorProps {
  entries: PeriodEntry[];
  /** end-month YYYY-MM of the currently selected entry. */
  value: string;
  onChange: (endMonth: string, kind: PeriodKind) => void;
  className?: string;
}

function addMonths(endMonth: string, delta: number): string {
  const [y, m] = endMonth.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + delta, 1));
  return `${d.getUTCFullYear()}-${(d.getUTCMonth() + 1).toString().padStart(2, "0")}`;
}

const MONTH_SHORT = [
  "Jan", "Feb", "Mar", "Apr", "May", "Jun",
  "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
];

function formatYearMonthShort(endMonth: string): string {
  const [y, m] = endMonth.split("-").map(Number);
  return `${MONTH_SHORT[m - 1]} '${(y % 100).toString().padStart(2, "0")}`;
}

/** Format the full 6-month window as a human range, e.g. "Dec '25 – May '26". */
export function formatPeriodRange(endMonth: string): string {
  const start = addMonths(endMonth, -5);
  return `${formatYearMonthShort(start)} – ${formatYearMonthShort(endMonth)}`;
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
            return (
              <span className="flex items-center gap-2 min-w-0">
                <span className="truncate">{formatPeriodRange(current.endMonth)}</span>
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
              <span>{formatPeriodRange(e.endMonth)}</span>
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

/**
 * Build the canonical 3-entry list given the in-progress end-month.
 */
export function buildPeriodEntries(
  currentEndMonth: string,
  options: { pastDisabled?: boolean; currentDisabled?: boolean } = {},
): PeriodEntry[] {
  return [
    { endMonth: addMonths(currentEndMonth, -1), kind: "past", disabled: options.pastDisabled },
    { endMonth: currentEndMonth, kind: "current", disabled: options.currentDisabled },
    { endMonth: addMonths(currentEndMonth, 1), kind: "future" },
  ];
}

export default PeriodSelector;
