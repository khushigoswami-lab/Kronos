"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

export interface ChapterSettings {
  maxPerSlide?: number;
  requireProfileOtp?: boolean;
  /** Chapter default overflow cap for champions_auto roles (1–20). */
  championsMaxSlidePages?: number;
  [key: string]: unknown;
}

async function fetchChapterSettings(chapterId: string): Promise<ChapterSettings> {
  const response = await fetch(`/api/chapters/${chapterId}/settings`);
  if (!response.ok) {
    throw new Error("Failed to fetch chapter settings");
  }
  const json = await response.json();
  return (json.data ?? {}) as ChapterSettings;
}

async function updateChapterSettings({
  chapterId,
  data,
}: {
  chapterId: string;
  data: Partial<ChapterSettings>;
}): Promise<ChapterSettings> {
  const response = await fetch(`/api/chapters/${chapterId}/settings`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
  });
  if (!response.ok) {
    const error = await response.json().catch(() => ({}));
    throw new Error(error.error || "Failed to update chapter settings");
  }
  const json = await response.json();
  return (json.data ?? {}) as ChapterSettings;
}

export function useChapterSettings(chapterId: string | null | undefined) {
  return useQuery({
    queryKey: ["chapter-settings", chapterId],
    queryFn: () => fetchChapterSettings(chapterId as string),
    enabled: !!chapterId,
  });
}

export function useUpdateChapterSettings() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: updateChapterSettings,
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({
        queryKey: ["chapter-settings", variables.chapterId],
      });
      // Also invalidate the full chapter fetch so any consumers see fresh settings
      queryClient.invalidateQueries({ queryKey: ["chapter", variables.chapterId] });
    },
  });
}
