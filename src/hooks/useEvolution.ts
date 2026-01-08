import { useQuery } from "@tanstack/react-query";

type TrendType = "improving" | "declining" | "stable";

interface MonthScore {
  totalScore: number | null;
  color: string;
}

interface MemberEvolution {
  memberId: string;
  memberName: string;
  company: string;
  scores: Record<string, MonthScore>;
  average: number | null;
  averageColor: string;
  trend: TrendType;
  trendData: {
    firstHalfAvg: number | null;
    secondHalfAvg: number | null;
    change: number | null;
  };
}

interface EvolutionSummary {
  chapterAverage: number;
  improvingCount: number;
  decliningCount: number;
  stableCount: number;
}

interface EvolutionData {
  year: number;
  months: string[];
  members: MemberEvolution[];
  summary: EvolutionSummary;
}

interface EvolutionResponse {
  data: EvolutionData;
}

interface UseEvolutionOptions {
  chapterId: string | null;
  year?: number;
  startMonth?: string;
  endMonth?: string;
  sortBy?: "name" | "average";
  sortOrder?: "asc" | "desc";
}

async function fetchEvolution(options: UseEvolutionOptions): Promise<EvolutionData> {
  const params = new URLSearchParams();

  if (options.year) {
    params.set("year", String(options.year));
  }
  if (options.startMonth) {
    params.set("startMonth", options.startMonth);
  }
  if (options.endMonth) {
    params.set("endMonth", options.endMonth);
  }
  if (options.sortBy) {
    params.set("sortBy", options.sortBy);
  }
  if (options.sortOrder) {
    params.set("sortOrder", options.sortOrder);
  }

  const url = `/api/chapters/${options.chapterId}/scores/evolution?${params.toString()}`;
  const res = await fetch(url);

  if (!res.ok) {
    const error = await res.json().catch(() => ({ error: "Failed to fetch evolution data" }));
    throw new Error(error.error || "Failed to fetch evolution data");
  }

  const json: EvolutionResponse = await res.json();
  return json.data;
}

export function useEvolution(options: UseEvolutionOptions) {
  return useQuery({
    queryKey: [
      "evolution",
      options.chapterId,
      options.year,
      options.startMonth,
      options.endMonth,
      options.sortBy,
      options.sortOrder,
    ],
    queryFn: () => fetchEvolution(options),
    enabled: !!options.chapterId,
    staleTime: 5 * 60 * 1000, // 5 minutes
  });
}

export type { MemberEvolution, EvolutionData, EvolutionSummary, MonthScore, TrendType };
