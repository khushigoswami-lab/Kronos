"use client";

import { useQuery } from "@tanstack/react-query";
import type { PerformanceReportSummary, PerformanceReportRow } from "@/lib/reports/performance-report";

export interface PerformanceReportData {
  summary: PerformanceReportSummary;
  members: PerformanceReportRow[];
}

export function usePerformanceReport(chapterId: string | null, month?: string) {
  return useQuery({
    queryKey: ["performance-report", chapterId, month],
    queryFn: async () => {
      const params = new URLSearchParams();
      if (month) params.set("month", month);
      const res = await fetch(
        `/api/chapters/${chapterId}/performance-reports?${params}`,
      );
      if (!res.ok) throw new Error("Failed to fetch performance report");
      return res.json() as Promise<PerformanceReportData>;
    },
    enabled: !!chapterId,
  });
}
