"use client";

import { useQuery } from "@tanstack/react-query";

interface DataRange {
  hasData: boolean;
  earliestMonth: string | null;
  latestMonth: string | null;
  latestYear: number | null;
  yearsWithData: number[];
  recommended: {
    startMonth: string | null;
    endMonth: string | null;
  };
}

async function fetchDataRange(chapterId: string): Promise<DataRange> {
  const res = await fetch(`/api/chapters/${chapterId}/data-range`);

  if (!res.ok) {
    throw new Error("Failed to fetch data range");
  }

  const json = await res.json();
  return json.data;
}

export function useDataRange(chapterId: string | null) {
  return useQuery({
    queryKey: ["dataRange", chapterId],
    queryFn: () => fetchDataRange(chapterId!),
    enabled: !!chapterId,
    staleTime: 5 * 60 * 1000, // 5 minutes
  });
}

export type { DataRange };
