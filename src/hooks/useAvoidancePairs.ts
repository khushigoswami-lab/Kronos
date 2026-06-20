"use client";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";

type AvoidancePairMember = { id: string; firstName: string; lastName: string };
export type AvoidancePair = {
  id: string;
  chapterId: string;
  memberAId: string;
  memberBId: string;
  reason?: string | null;
  memberA: AvoidancePairMember;
  memberB: AvoidancePairMember;
};

const avoidanceKeys = {
  all: (chapterId: string) => ["avoidance-pairs", chapterId] as const,
};

export function useAvoidancePairs(chapterId: string | null) {
  return useQuery<AvoidancePair[]>({
    queryKey: avoidanceKeys.all(chapterId ?? ""),
    queryFn: async () => {
      const res = await fetch(`/api/chapters/${chapterId}/avoidance-pairs`);
      if (!res.ok) throw new Error("Failed to fetch avoidance pairs");
      const json = (await res.json()) as { data: AvoidancePair[] };
      return json.data;
    },
    enabled: !!chapterId,
  });
}

export function useAddAvoidancePair(chapterId: string | null) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      memberAId,
      memberBId,
      reason,
    }: {
      memberAId: string;
      memberBId: string;
      reason?: string;
    }) => {
      const res = await fetch(`/api/chapters/${chapterId}/avoidance-pairs`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ memberAId, memberBId, reason }),
      });
      // 409 = pair already exists — silently ignore
      if (res.status === 409) return null;
      if (!res.ok) throw new Error("Failed to add avoidance pair");
      const json = (await res.json()) as { data: AvoidancePair };
      return json.data;
    },
    onSuccess: () => {
      if (chapterId) {
        queryClient.invalidateQueries({ queryKey: avoidanceKeys.all(chapterId) });
      }
    },
  });
}

export function useRemoveAvoidancePair(chapterId: string | null) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ pairId }: { pairId: string }) => {
      const res = await fetch(
        `/api/chapters/${chapterId}/avoidance-pairs/${pairId}`,
        { method: "DELETE" }
      );
      if (!res.ok) throw new Error("Failed to remove avoidance pair");
      // 204 No Content — return void
    },
    onSuccess: () => {
      if (chapterId) {
        queryClient.invalidateQueries({ queryKey: avoidanceKeys.all(chapterId) });
      }
    },
  });
}
