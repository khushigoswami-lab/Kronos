"use client";

import { useQuery } from "@tanstack/react-query";

export interface PptSequence {
  id: string;
  name: string;
  deckType: string;
  isDefault: boolean;
  orderedSlideDefinitionIds: string[];
}

export function pptSequencesQueryKey(chapterId: string | null | undefined) {
  return ["ppt-sequences", chapterId] as const;
}

/** Saved decks for a chapter, default deck first (the API orders them). */
export function usePptSequences(chapterId: string | null | undefined) {
  const query = useQuery({
    queryKey: pptSequencesQueryKey(chapterId),
    enabled: Boolean(chapterId),
    queryFn: async () => {
      const res = await fetch(`/api/chapters/${chapterId}/ppt-sequences`);
      if (!res.ok) throw new Error("Failed to load sequences");
      return res.json() as Promise<{ data: PptSequence[] }>;
    },
  });

  const sequences = query.data?.data ?? [];
  const defaultSequence = sequences.find((sequence) => sequence.isDefault) ?? null;

  return {
    sequences,
    defaultSequence,
    isLoading: query.isLoading,
    error: query.error,
  };
}
