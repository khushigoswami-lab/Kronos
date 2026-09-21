"use client";

import { useQuery } from "@tanstack/react-query";
import type { TrafficLightMember } from "@/components/dashboard/TrafficLightsTable";

interface TrafficLightsSummary {
  totalMembers: number;
  greenCount: number;
  amberCount: number;
  redCount: number;
  greyCount: number;
  averageScore: number;
}

interface TrafficLightsReportPeriod {
  startMonth: string;
  endMonth: string;
  monthsCount: number;
}

interface TrafficLightsPagination {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

interface TrafficLightsResponse {
  data: {
    reportPeriod: TrafficLightsReportPeriod;
    members: TrafficLightMember[];
    summary: TrafficLightsSummary;
    pagination: TrafficLightsPagination;
  };
}

interface UseTrafficLightsParams {
  chapterId: string | null;
  startMonth: string;
  endMonth: string;
  sortBy: string;
  sortOrder: "asc" | "desc";
  page: number;
  limit: number;
  refetchInterval?: number | false;
}

async function fetchTrafficLights(
  params: UseTrafficLightsParams
): Promise<TrafficLightsResponse> {
  const queryParams = new URLSearchParams({
    startMonth: params.startMonth,
    endMonth: params.endMonth,
    sortBy: params.sortBy,
    sortOrder: params.sortOrder,
    page: params.page.toString(),
    limit: params.limit.toString(),
  });

  const response = await fetch(
    `/api/chapters/${params.chapterId}/scores/traffic-lights?${queryParams}`
  );

  if (!response.ok) {
    const error = await response.json();
    throw new Error(error.error || "Failed to fetch traffic lights data");
  }

  return response.json();
}

export function useTrafficLights(params: UseTrafficLightsParams) {
  return useQuery({
    queryKey: [
      "trafficLights",
      params.chapterId,
      params.startMonth,
      params.endMonth,
      params.sortBy,
      params.sortOrder,
      params.page,
      params.limit,
    ],
    queryFn: () => fetchTrafficLights(params),
    enabled: !!params.chapterId && !!params.startMonth && !!params.endMonth,
    refetchInterval: (query) => {
      if (params.refetchInterval !== undefined && params.refetchInterval !== false) {
        return params.refetchInterval;
      }
      const resp = query.state.data as TrafficLightsResponse | undefined;
      if (resp && resp.data?.summary?.totalMembers === 0) {
        return 8_000;
      }
      return false;
    },
  });
}

export type {
  TrafficLightsResponse,
  TrafficLightsSummary,
  TrafficLightsReportPeriod,
  TrafficLightsPagination,
  UseTrafficLightsParams,
};

export default useTrafficLights;
