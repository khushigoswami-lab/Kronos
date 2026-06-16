"use client";

import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";

export interface ChapterAudioTrack {
  id: string;
  chapterId: string;
  filename: string;
  mimeType: string;
  sizeBytes: number;
  createdAt: string;
  updatedAt: string;
  streamUrl: string;
}

async function fetchAudioTrack(chapterId: string): Promise<ChapterAudioTrack | null> {
  const res = await fetch(`/api/chapters/${chapterId}/audio-tracks`);
  if (!res.ok) throw new Error("Failed to fetch audio track");
  const json = await res.json();
  return json ?? null;
}

async function deleteAudioTrack({ chapterId, trackId }: { chapterId: string; trackId: string }) {
  const res = await fetch(`/api/chapters/${chapterId}/audio-tracks/${trackId}`, {
    method: "DELETE",
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error ?? "Failed to delete audio track");
  }
}

export function useChapterAudioTrack(chapterId: string | null | undefined) {
  return useQuery({
    queryKey: ["chapter-audio-track", chapterId],
    queryFn: () => fetchAudioTrack(chapterId as string),
    enabled: !!chapterId,
  });
}

export function useDeleteChapterAudioTrack() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: deleteAudioTrack,
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({
        queryKey: ["chapter-audio-track", variables.chapterId],
      });
    },
  });
}
