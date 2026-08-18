"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { PptLayoutOptionValue } from "@/lib/ppt/layout-options";

export interface PptLayoutOptionState {
  chapterId: string;
  pptLayoutOption: PptLayoutOptionValue;
}

async function fetchPptLayoutOption(chapterId: string): Promise<PptLayoutOptionState> {
  const response = await fetch(`/api/chapters/${chapterId}/ppt-layout-option`);
  if (!response.ok) {
    throw new Error("Failed to fetch PPT layout option");
  }
  return (await response.json()) as PptLayoutOptionState;
}

async function updatePptLayoutOption({
  chapterId,
  pptLayoutOption,
}: {
  chapterId: string;
  pptLayoutOption: PptLayoutOptionValue;
}): Promise<PptLayoutOptionState> {
  const response = await fetch(`/api/chapters/${chapterId}/ppt-layout-option`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ pptLayoutOption }),
  });
  if (!response.ok) {
    const error = await response.json().catch(() => ({}));
    throw new Error(error.error || "Failed to update PPT layout option");
  }
  return (await response.json()) as PptLayoutOptionState;
}

export function usePptLayoutOption(chapterId: string | null | undefined) {
  return useQuery({
    queryKey: ["ppt-layout-option", chapterId],
    queryFn: () => fetchPptLayoutOption(chapterId as string),
    enabled: !!chapterId,
  });
}

export function useUpdatePptLayoutOption() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: updatePptLayoutOption,
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({
        queryKey: ["ppt-layout-option", variables.chapterId],
      });
      queryClient.invalidateQueries({ queryKey: ["chapter", variables.chapterId] });
    },
  });
}
