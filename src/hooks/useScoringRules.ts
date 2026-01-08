"use client";

import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { UpdateScoringRulesInput, Threshold, TotalScoreThreshold, MetricName } from "@/lib/validations/scoring-rules";

interface ScoringRuleData {
  id?: string;
  metricName: MetricName;
  thresholds: Threshold[];
  maxScore: number;
  measurementPeriod: "weekly" | "rolling_6_months";
  isActive: boolean;
}

interface ScoringRulesResponse {
  data: {
    rules: ScoringRuleData[];
    totalScoreThresholds: TotalScoreThreshold[];
    isDefault?: boolean;
    isCustom?: boolean;
    chapterId?: string;
  };
}

async function fetchGlobalScoringRules(): Promise<ScoringRulesResponse> {
  const response = await fetch("/api/scoring-rules");
  if (!response.ok) {
    throw new Error("Failed to fetch scoring rules");
  }
  return response.json();
}

async function fetchChapterScoringRules(chapterId: string): Promise<ScoringRulesResponse> {
  const response = await fetch(`/api/chapters/${chapterId}/scoring-rules`);
  if (!response.ok) {
    throw new Error("Failed to fetch chapter scoring rules");
  }
  return response.json();
}

async function updateGlobalScoringRules(
  data: UpdateScoringRulesInput
): Promise<ScoringRulesResponse> {
  const response = await fetch("/api/scoring-rules", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
  });
  if (!response.ok) {
    const error = await response.json();
    throw new Error(error.error || "Failed to update scoring rules");
  }
  return response.json();
}

async function updateChapterScoringRules(
  chapterId: string,
  data: UpdateScoringRulesInput | { resetToGlobal: boolean }
): Promise<ScoringRulesResponse> {
  const response = await fetch(`/api/chapters/${chapterId}/scoring-rules`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
  });
  if (!response.ok) {
    const error = await response.json();
    throw new Error(error.error || "Failed to update chapter scoring rules");
  }
  return response.json();
}

export function useGlobalScoringRules() {
  return useQuery({
    queryKey: ["scoringRules", "global"],
    queryFn: fetchGlobalScoringRules,
  });
}

export function useChapterScoringRules(chapterId: string | null) {
  return useQuery({
    queryKey: ["scoringRules", "chapter", chapterId],
    queryFn: () => fetchChapterScoringRules(chapterId!),
    enabled: !!chapterId,
  });
}

export function useUpdateGlobalScoringRules() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: updateGlobalScoringRules,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["scoringRules"] });
    },
  });
}

export function useUpdateChapterScoringRules(chapterId: string | null) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (data: UpdateScoringRulesInput | { resetToGlobal: boolean }) =>
      updateChapterScoringRules(chapterId!, data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["scoringRules"] });
    },
  });
}

export type { ScoringRuleData, ScoringRulesResponse };
