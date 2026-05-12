"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

export interface ChapterScheduling {
  slipCutoffDayOffset: number;
  slipCutoffTimeOfDay: string;
}

async function fetchChapterScheduling(
  chapterId: string,
): Promise<ChapterScheduling> {
  const response = await fetch(`/api/chapters/${chapterId}/scheduling`);
  if (!response.ok) {
    throw new Error("Failed to fetch chapter scheduling");
  }
  const json = await response.json();
  return (json.data ?? {}) as ChapterScheduling;
}

async function updateChapterScheduling({
  chapterId,
  data,
}: {
  chapterId: string;
  data: Partial<ChapterScheduling>;
}): Promise<ChapterScheduling> {
  const response = await fetch(`/api/chapters/${chapterId}/scheduling`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
  });
  if (!response.ok) {
    const error = await response.json().catch(() => ({}));
    throw new Error(error.error || "Failed to update chapter scheduling");
  }
  const json = await response.json();
  return (json.data ?? {}) as ChapterScheduling;
}

export function useChapterScheduling(chapterId: string | null | undefined) {
  return useQuery({
    queryKey: ["chapter-scheduling", chapterId],
    queryFn: () => fetchChapterScheduling(chapterId as string),
    enabled: !!chapterId,
  });
}

export function useUpdateChapterScheduling() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: updateChapterScheduling,
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({
        queryKey: ["chapter-scheduling", variables.chapterId],
      });
      // Keep the full chapter fetch in sync so consumers that read scheduling
      // off the chapter object also refresh.
      queryClient.invalidateQueries({
        queryKey: ["chapter", variables.chapterId],
      });
    },
  });
}
