"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { SlideTargetSelection } from "../components/SlideTargetDropdown";

export type TargetLayoutInput = {
  masterLayoutId: string;
  expectedUpdatedAt: string;
  scope: SlideTargetSelection["scope"];
  selectedSlideKeys?: string[];
};

async function targetLayout(
  chapterId: string,
  input: TargetLayoutInput,
): Promise<{ success: boolean }> {
  const res = await fetch(`/api/chapters/${chapterId}/slide-definitions/target-layout`, {
    method: "POST",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify(input),
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}) as { error?: string });
    throw new Error(body.error ?? `Failed to set target layout (HTTP ${res.status})`);
  }
  return res.json();
}

export function useTargetLayout(chapterId: string | null) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (input: TargetLayoutInput) => {
      if (!chapterId) {
        return Promise.reject(new Error("No chapter selected"));
      }
      return targetLayout(chapterId, input);
    },
    onSuccess: () => {
      if (chapterId) {
        queryClient.invalidateQueries({ queryKey: ["chapter", chapterId] });
        queryClient.invalidateQueries({ queryKey: ["slide-definitions", chapterId] });
      }
    },
  });
}
