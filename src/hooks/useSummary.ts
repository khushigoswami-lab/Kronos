import { useQuery } from "@tanstack/react-query";

interface MonthlyAverage {
  month: string;
  average: number;
  memberCount: number;
}

interface ColorDistribution {
  green: number;
  amber: number;
  red: number;
  grey: number;
}

interface MetricAverage {
  average: number;
  maxPossible: number;
  percentOfMax: number;
}

interface TopPerformer {
  memberId: string;
  name: string;
  company: string;
  totalScore: number;
  color: string;
}

interface NeedsAttention {
  memberId: string;
  name: string;
  company: string;
  totalScore: number;
  color: string;
  issue: "low" | "declining";
}

interface MostImproved {
  memberId: string;
  name: string;
  company: string;
  improvement: number;
  previousScore: number;
  currentScore: number;
}

interface OverallStats {
  totalMembers: number;
  activeMembers: number;
  chapterAverage: number;
  previousPeriodAverage: number | null;
  change: number | null;
  trend: "improving" | "declining" | "stable";
}

export interface SummaryData {
  monthlyAverages: MonthlyAverage[];
  colorDistribution: ColorDistribution;
  metricAverages: Record<string, MetricAverage>;
  topPerformers: TopPerformer[];
  needsAttention: NeedsAttention[];
  mostImproved: MostImproved[];
  overallStats: OverallStats;
}

interface SummaryResponse {
  data: SummaryData;
}

interface UseSummaryOptions {
  chapterId: string | null;
  startMonth?: string;
  endMonth?: string;
}

async function fetchSummary(options: UseSummaryOptions): Promise<SummaryData> {
  const params = new URLSearchParams();

  if (options.startMonth) {
    params.set("startMonth", options.startMonth);
  }
  if (options.endMonth) {
    params.set("endMonth", options.endMonth);
  }

  const url = `/api/chapters/${options.chapterId}/scores/summary?${params.toString()}`;
  const res = await fetch(url);

  if (!res.ok) {
    const error = await res.json().catch(() => ({ error: "Failed to fetch summary data" }));
    throw new Error(error.error || "Failed to fetch summary data");
  }

  const json: SummaryResponse = await res.json();
  return json.data;
}

export function useSummary(options: UseSummaryOptions) {
  return useQuery({
    queryKey: ["summary", options.chapterId, options.startMonth, options.endMonth],
    queryFn: () => fetchSummary(options),
    enabled: !!options.chapterId,
    staleTime: 5 * 60 * 1000, // 5 minutes
  });
}

export type {
  MonthlyAverage,
  ColorDistribution,
  MetricAverage,
  TopPerformer,
  NeedsAttention,
  MostImproved,
  OverallStats,
};
