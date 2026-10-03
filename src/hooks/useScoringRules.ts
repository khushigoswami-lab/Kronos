"use client";

import { useEffect, useRef } from "react";
import { useSession } from "next-auth/react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useChapterContext } from "@/contexts/ChapterContext";
import { actorCacheScope } from "@/lib/authorization/cache-scope";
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

class ScoringRulesApiError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
    this.name = "ScoringRulesApiError";
  }
}

function contextChangedError(): DOMException {
  return new DOMException("The actor or selected chapter changed", "AbortError");
}

async function request<T>(url: string, options: RequestInit = {}): Promise<T> {
  const response = await fetch(url, { ...options, cache: "no-store" });
  const body = await response.json().catch(() => null);
  if (!response.ok) {
    throw new ScoringRulesApiError("Scoring rules are unavailable for this account.", response.status);
  }
  if (body === null) {
    throw new Error("Scoring rules did not return a response.");
  }
  return body as T;
}

async function fetchGlobalScoringRules(signal: AbortSignal): Promise<ScoringRulesResponse> {
  return request<ScoringRulesResponse>("/api/scoring-rules", { signal });
}

async function fetchChapterScoringRules(chapterId: string, signal: AbortSignal): Promise<ScoringRulesResponse> {
  return request<ScoringRulesResponse>(`/api/chapters/${encodeURIComponent(chapterId)}/scoring-rules`, { signal });
}

function useScoringRulesTransport(explicitChapterId?: string | null) {
  const { data: session, status } = useSession();
  const { selectedChapterId } = useChapterContext();
  const chapterId = explicitChapterId === undefined ? selectedChapterId : explicitChapterId;
  const actor = status === "authenticated" ? session?.user : null;
  const actorId = actor?.id ?? null;
  const scope = actorCacheScope(actor, chapterId);
  const currentScope = useRef(scope);
  currentScope.current = scope;
  const controllers = useRef(new Set<AbortController>());
  const queryClient = useQueryClient();

  useEffect(() => {
    const active = controllers.current;
    return () => {
      active.forEach((controller) => controller.abort());
      active.clear();
    };
  }, [scope]);

  const update = async <T,>(url: string, data: UpdateScoringRulesInput | { resetToGlobal: boolean }): Promise<T> => {
    if (!actorId) {
      throw new ScoringRulesApiError("Sign in before changing scoring rules.", 401);
    }

    const controller = new AbortController();
    controllers.current.add(controller);
    try {
      const result = await request<T>(url, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
        signal: controller.signal,
      });
      if (controller.signal.aborted || currentScope.current !== scope) {
        throw contextChangedError();
      }
      return result;
    } finally {
      controllers.current.delete(controller);
    }
  };

  const invalidate = () => {
    if (currentScope.current === scope) {
      void queryClient.invalidateQueries({ queryKey: ["scoringRules"] });
    }
  };

  return {
    actorId,
    chapterId,
    scope,
    enabled: status === "authenticated" && !!actorId,
    update,
    invalidate,
  };
}

export function useGlobalScoringRules() {
  const transport = useScoringRulesTransport();
  const query = useQuery({
    queryKey: ["scoringRules", "global", transport.scope],
    queryFn: ({ signal }) => fetchGlobalScoringRules(signal),
    enabled: transport.enabled,
    retry: false,
    gcTime: 0,
  });
  return { ...query, data: query.isError ? undefined : query.data };
}

export function useChapterScoringRules(chapterId: string | null) {
  const transport = useScoringRulesTransport(chapterId);
  const query = useQuery({
    queryKey: ["scoringRules", "chapter", chapterId, transport.scope],
    queryFn: ({ signal }) => fetchChapterScoringRules(chapterId!, signal),
    enabled: transport.enabled && !!chapterId,
    retry: false,
    gcTime: 0,
  });
  return { ...query, data: query.isError ? undefined : query.data };
}

export function useUpdateGlobalScoringRules() {
  const transport = useScoringRulesTransport();
  return useMutation({
    mutationFn: (data: UpdateScoringRulesInput) => transport.update<ScoringRulesResponse>("/api/scoring-rules", data),
    onSuccess: transport.invalidate,
  });
}

export function useUpdateChapterScoringRules(chapterId: string | null) {
  const transport = useScoringRulesTransport(chapterId);
  return useMutation({
    mutationFn: (data: UpdateScoringRulesInput | { resetToGlobal: boolean }) => {
      if (!chapterId) {
        return Promise.reject(new ScoringRulesApiError("Select a chapter before changing scoring rules.", 400));
      }
      return transport.update<ScoringRulesResponse>(`/api/chapters/${encodeURIComponent(chapterId)}/scoring-rules`, data);
    },
    onSuccess: transport.invalidate,
  });
}

export type { ScoringRuleData, ScoringRulesResponse };
