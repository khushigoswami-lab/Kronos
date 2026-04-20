"use client";

import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";

export interface SlideDefinition {
  id: string;
  chapterId: string;
  slideKey: string;
  label: string;
  slideType: "STATIC" | "DATA_DRIVEN" | "DESIGNATION" | "RULES_BASED";
  section: string;
  templateKey: string;
  displayOrder: number;
  isEnabled: boolean;
  isCustom: boolean;
  config: Record<string, unknown>;
}

export function useSlideDefinitions(chapterId: string | null, enabledOnly = false) {
  return useQuery({
    queryKey: ["slide-definitions", chapterId, enabledOnly],
    queryFn: async () => {
      const params = new URLSearchParams();
      if (!enabledOnly) params.set("enabledOnly", "false");
      const res = await fetch(`/api/chapters/${chapterId}/slide-definitions?${params}`);
      if (!res.ok) throw new Error("Failed to fetch slide definitions");
      return res.json() as Promise<{ data: SlideDefinition[]; sections: string[] }>;
    },
    enabled: !!chapterId,
  });
}

export function useCreateSlide(chapterId: string | null) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (data: {
      label: string;
      slideType: string;
      section: string;
      templateKey: string;
      displayOrder?: number;
    }) => {
      const res = await fetch(`/api/chapters/${chapterId}/slide-definitions`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      if (!res.ok) throw new Error("Failed to create slide");
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["slide-definitions", chapterId] });
    },
  });
}

export function useUpdateSlide(chapterId: string | null) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ slideId, ...data }: { slideId: string; label?: string; isEnabled?: boolean; section?: string; config?: Record<string, unknown> }) => {
      const res = await fetch(`/api/chapters/${chapterId}/slide-definitions/${slideId}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      if (!res.ok) throw new Error("Failed to update slide");
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["slide-definitions", chapterId] });
    },
  });
}

export function useDeleteSlide(chapterId: string | null) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (slideId: string) => {
      const res = await fetch(`/api/chapters/${chapterId}/slide-definitions/${slideId}`, {
        method: "DELETE",
      });
      if (!res.ok) {
        const body = await res.json();
        throw new Error(body.error || "Failed to delete slide");
      }
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["slide-definitions", chapterId] });
    },
  });
}

export function useReorderSlides(chapterId: string | null) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (orderedIds: string[]) => {
      const res = await fetch(`/api/chapters/${chapterId}/slide-definitions/reorder`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ orderedIds }),
      });
      if (!res.ok) throw new Error("Failed to reorder slides");
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["slide-definitions", chapterId] });
    },
  });
}

export function useCloneSlide(chapterId: string | null) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (slideId: string) => {
      const res = await fetch(`/api/chapters/${chapterId}/slide-definitions/${slideId}/clone`, {
        method: "POST",
      });
      if (!res.ok) throw new Error("Failed to clone slide");
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["slide-definitions", chapterId] });
    },
  });
}
