"use client";

import { useState, useCallback, useEffect } from "react";
import { useSearchParams, useRouter, usePathname } from "next/navigation";

export type DateRangePreset = "current_month" | "last_6_months" | "last_12_months" | "year_to_date" | "custom";

export interface DateRange {
  startMonth: string; // YYYY-MM format
  endMonth: string; // YYYY-MM format
}

interface UseDateRangeOptions {
  defaultPreset?: DateRangePreset;
  persistToUrl?: boolean;
  persistToLocalStorage?: boolean;
  localStorageKey?: string;
}

function getMonthsAgo(months: number): string {
  const date = new Date();
  date.setMonth(date.getMonth() - months + 1);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
}

function getCurrentMonth(): string {
  const date = new Date();
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
}

function getYearStart(): string {
  const date = new Date();
  return `${date.getFullYear()}-01`;
}

function getDateRangeFromPreset(preset: DateRangePreset): DateRange {
  const endMonth = getCurrentMonth();

  switch (preset) {
    case "current_month":
      return { startMonth: endMonth, endMonth };
    case "last_6_months":
      return { startMonth: getMonthsAgo(6), endMonth };
    case "last_12_months":
      return { startMonth: getMonthsAgo(12), endMonth };
    case "year_to_date":
      return { startMonth: getYearStart(), endMonth };
    case "custom":
      // For custom, just return current month as default
      return { startMonth: endMonth, endMonth };
    default:
      return { startMonth: endMonth, endMonth };
  }
}

function detectPresetFromRange(range: DateRange): DateRangePreset {
  const { startMonth, endMonth } = range;
  const currentMonth = getCurrentMonth();
  const last6 = getMonthsAgo(6);
  const last12 = getMonthsAgo(12);
  const yearStart = getYearStart();

  if (endMonth === currentMonth) {
    if (startMonth === currentMonth) return "current_month";
    if (startMonth === last6) return "last_6_months";
    if (startMonth === last12) return "last_12_months";
    if (startMonth === yearStart) return "year_to_date";
  }

  return "custom";
}

export function useDateRange(options: UseDateRangeOptions = {}) {
  const {
    defaultPreset = "current_month",
    persistToUrl = true,
    persistToLocalStorage = true,
    localStorageKey = "tlr-date-range",
  } = options;

  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  // Initialize from URL, localStorage, or default
  const getInitialRange = useCallback((): { range: DateRange; preset: DateRangePreset } => {
    // First try URL params
    const urlStart = searchParams.get("startMonth");
    const urlEnd = searchParams.get("endMonth");

    if (urlStart && urlEnd && isValidMonth(urlStart) && isValidMonth(urlEnd)) {
      const range = { startMonth: urlStart, endMonth: urlEnd };
      return { range, preset: detectPresetFromRange(range) };
    }

    // Then try localStorage
    if (persistToLocalStorage && typeof window !== "undefined") {
      try {
        const stored = localStorage.getItem(localStorageKey);
        if (stored) {
          const parsed = JSON.parse(stored);
          if (parsed.startMonth && parsed.endMonth) {
            const range = { startMonth: parsed.startMonth, endMonth: parsed.endMonth };
            return { range, preset: detectPresetFromRange(range) };
          }
        }
      } catch {
        // Ignore parse errors
      }
    }

    // Fall back to default preset
    return { range: getDateRangeFromPreset(defaultPreset), preset: defaultPreset };
  }, [searchParams, persistToLocalStorage, localStorageKey, defaultPreset]);

  const initial = getInitialRange();
  const [dateRange, setDateRangeState] = useState<DateRange>(initial.range);
  const [preset, setPresetState] = useState<DateRangePreset>(initial.preset);

  // Update URL and localStorage when range changes
  const updateRange = useCallback(
    (range: DateRange, newPreset: DateRangePreset) => {
      setDateRangeState(range);
      setPresetState(newPreset);

      // Update localStorage
      if (persistToLocalStorage && typeof window !== "undefined") {
        try {
          localStorage.setItem(localStorageKey, JSON.stringify(range));
        } catch {
          // Ignore storage errors
        }
      }

      // Update URL
      if (persistToUrl) {
        const params = new URLSearchParams(searchParams.toString());
        params.set("startMonth", range.startMonth);
        params.set("endMonth", range.endMonth);
        router.replace(`${pathname}?${params.toString()}`);
      }
    },
    [persistToLocalStorage, persistToUrl, localStorageKey, pathname, router, searchParams]
  );

  const setPreset = useCallback(
    (newPreset: DateRangePreset) => {
      if (newPreset !== "custom") {
        const range = getDateRangeFromPreset(newPreset);
        updateRange(range, newPreset);
      } else {
        // Keep current range but mark as custom
        setPresetState("custom");
      }
    },
    [updateRange]
  );

  const setCustomRange = useCallback(
    (startMonth: string, endMonth: string) => {
      if (!isValidMonth(startMonth) || !isValidMonth(endMonth)) {
        return;
      }
      if (startMonth > endMonth) {
        return;
      }
      updateRange({ startMonth, endMonth }, "custom");
    },
    [updateRange]
  );

  // Get available months for pickers
  const getAvailableMonths = useCallback((count: number = 24): string[] => {
    const months: string[] = [];
    const today = new Date();

    for (let i = 0; i < count; i++) {
      const date = new Date(today.getFullYear(), today.getMonth() - i, 1);
      months.push(`${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`);
    }

    return months;
  }, []);

  return {
    dateRange,
    preset,
    setPreset,
    setCustomRange,
    getAvailableMonths,
    isCustom: preset === "custom",
  };
}

function isValidMonth(month: string): boolean {
  if (!/^\d{4}-\d{2}$/.test(month)) return false;
  const [year, mo] = month.split("-").map(Number);
  return year >= 2000 && year <= 2100 && mo >= 1 && mo <= 12;
}

export function formatMonth(month: string): string {
  const [year, mo] = month.split("-").map(Number);
  const date = new Date(year, mo - 1, 1);
  return date.toLocaleDateString("en-US", { month: "short", year: "numeric" });
}

export function formatDateRange(range: DateRange): string {
  return `${formatMonth(range.startMonth)} - ${formatMonth(range.endMonth)}`;
}

export default useDateRange;
