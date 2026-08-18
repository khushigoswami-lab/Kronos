"use client";

import { useQuery } from "@tanstack/react-query";
import type { FormMonitoringMetrics, MissingDataMember, NameMismatchMember } from "@/lib/vp/form-monitoring";

export interface FormMonitoringData {
  metrics: FormMonitoringMetrics;
  missingDataMembers: MissingDataMember[];
  nameMismatchMembers: NameMismatchMember[];
}

export function useFormMonitoring(chapterId: string | null) {
  return useQuery({
    queryKey: ["form-monitoring", chapterId],
    queryFn: async () => {
      const res = await fetch(`/api/chapters/${chapterId}/form-monitoring`);
      if (!res.ok) throw new Error("Failed to fetch form monitoring data");
      return res.json() as Promise<FormMonitoringData>;
    },
    enabled: !!chapterId,
  });
}
