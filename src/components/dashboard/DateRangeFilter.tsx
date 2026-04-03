"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Calendar, ChevronDown, Check } from "lucide-react";
import {
  type DateRange,
  type DateRangePreset,
  formatDateRange,
  formatMonth,
} from "@/hooks/useDateRange";

interface DateRangeFilterProps {
  dateRange: DateRange;
  preset: DateRangePreset;
  onPresetChange: (preset: DateRangePreset) => void;
  onCustomRangeChange: (startMonth: string, endMonth: string) => void;
  availableMonths?: string[];
  showInlineDateRange?: boolean;
}

const PRESET_OPTIONS: { value: DateRangePreset; label: string }[] = [
  { value: "current_month", label: "Current Month" },
  { value: "last_6_months", label: "Last 6 Months" },
  { value: "last_12_months", label: "Last 12 Months" },
  { value: "year_to_date", label: "Year to Date" },
  { value: "custom", label: "Custom Range" },
];

export function DateRangeFilter({
  dateRange,
  preset,
  onPresetChange,
  onCustomRangeChange,
  availableMonths = [],
  showInlineDateRange = true,
}: DateRangeFilterProps) {
  const [isCustomOpen, setIsCustomOpen] = useState(false);
  const [customStart, setCustomStart] = useState(dateRange.startMonth);
  const [customEnd, setCustomEnd] = useState(dateRange.endMonth);

  const handlePresetSelect = (newPreset: DateRangePreset) => {
    if (newPreset === "custom") {
      setCustomStart(dateRange.startMonth);
      setCustomEnd(dateRange.endMonth);
      setIsCustomOpen(true);
    } else {
      onPresetChange(newPreset);
      setIsCustomOpen(false);
    }
  };

  const handleApplyCustomRange = () => {
    if (customStart && customEnd && customStart <= customEnd) {
      onCustomRangeChange(customStart, customEnd);
      setIsCustomOpen(false);
    }
  };

  const displayLabel = preset === "custom"
    ? formatDateRange(dateRange)
    : PRESET_OPTIONS.find(o => o.value === preset)?.label || "Select range";

  return (
    <div className="flex items-center gap-2">
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="outline" className="min-w-[140px] sm:min-w-[200px] justify-between">
            <div className="flex items-center gap-2">
              <Calendar className="h-4 w-4" />
              <span className="truncate">{displayLabel}</span>
            </div>
            <ChevronDown className="h-4 w-4 opacity-50 flex-shrink-0" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-[240px]">
          {PRESET_OPTIONS.filter(o => o.value !== "custom").map((option) => (
            <DropdownMenuItem
              key={option.value}
              onClick={() => handlePresetSelect(option.value)}
              className="flex items-center justify-between"
            >
              <span>{option.label}</span>
              {preset === option.value && (
                <Check className="h-4 w-4" />
              )}
            </DropdownMenuItem>
          ))}
          <DropdownMenuSeparator />
          <DropdownMenuItem
            onClick={() => handlePresetSelect("custom")}
            className="flex items-center justify-between"
          >
            <span>Custom Range...</span>
            {preset === "custom" && (
              <Check className="h-4 w-4" />
            )}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      {/* Custom Range Popover */}
      {isCustomOpen && (
        <div className="fixed inset-0 z-50 flex items-start justify-center pt-20 bg-black/20">
          <div className="bg-background border rounded-lg shadow-lg p-4 min-w-[320px]">
            <h4 className="font-medium mb-4">Custom Date Range</h4>

            <div className="space-y-4">
              <div>
                <label className="text-sm text-muted-foreground mb-1.5 block">
                  Start Month
                </label>
                <Select
                  value={customStart}
                  onValueChange={setCustomStart}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Select start month" />
                  </SelectTrigger>
                  <SelectContent>
                    {availableMonths.map((month) => (
                      <SelectItem
                        key={month}
                        value={month}
                        disabled={Boolean(customEnd && month > customEnd)}
                      >
                        {formatMonth(month)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div>
                <label className="text-sm text-muted-foreground mb-1.5 block">
                  End Month
                </label>
                <Select
                  value={customEnd}
                  onValueChange={setCustomEnd}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Select end month" />
                  </SelectTrigger>
                  <SelectContent>
                    {availableMonths.map((month) => (
                      <SelectItem
                        key={month}
                        value={month}
                        disabled={Boolean(customStart && month < customStart)}
                      >
                        {formatMonth(month)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {customStart && customEnd && customStart > customEnd && (
                <p className="text-sm text-destructive">
                  Start month must be before end month
                </p>
              )}
            </div>

            <div className="flex justify-end gap-2 mt-6">
              <Button
                variant="outline"
                onClick={() => setIsCustomOpen(false)}
              >
                Cancel
              </Button>
              <Button
                onClick={handleApplyCustomRange}
                disabled={!customStart || !customEnd || customStart > customEnd}
              >
                Apply
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Show current range as text when using preset */}
      {showInlineDateRange && preset !== "custom" && (
        <span className="text-sm text-muted-foreground hidden sm:inline">
          {formatDateRange(dateRange)}
        </span>
      )}
    </div>
  );
}

export default DateRangeFilter;
