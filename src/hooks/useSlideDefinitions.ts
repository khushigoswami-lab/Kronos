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
  /**
   * R11 / M34 — last-edit metadata for the /slide-manager edit-history
   * badge. For DESIGNATION rows the API resolves MAX of
   * (SlideDefinition.updatedAt, latest RoleSlideMapping.updatedAt for the
   * slideKey, latest ChapterDesignation.updatedAt for the linked role) and
   * pairs it with the matching editor's display name. updatedBy is null
   * for legacy / cron / system writes and renders as relative-time only.
   */
  updatedAt?: string | null;
  updatedBy?: string | null;
}

/** Cumulative 1-based position(s) of a row in the final rendered deck. */
export type SlideRange = { start: number; end: number };

export interface SlideDefinitionsResponse {
  data: SlideDefinition[];
  sections: string[];
  /**
   * Cumulative rendered slide positions keyed by slideKey. May be absent on
   * older server builds — consumers should treat missing numbering as "not
   * available" rather than empty. A `{ start: 0, end: 0 }` entry means the
   * row produces no rendered slides (disabled, or empty data).
   *
   * R12-architecture: positions are sourced from Chapter.lastDeckNumbering,
   * a per-position list of slide keys captured at the last successful
   * /generate-full. The map is only as fresh as the last regen — see
   * `numberingGeneratedAt` for the timestamp surfaced in /slide-manager.
   * Slides created or modified after the last regen render with `—` in the
   * position column until the next regen.
   */
  numbering?: Record<string, SlideRange>;
  /** ISO timestamp of the last /generate-full that populated `numbering`,
   *  or null when no deck has been generated yet. */
  numberingGeneratedAt?: string | null;
  /** Total slides in the deck the cache was captured from. */
  numberingSlidesCount?: number | null;
}

export function useSlideDefinitions(chapterId: string | null, enabledOnly = false) {
  return useQuery({
    queryKey: ["slide-definitions", chapterId, enabledOnly],
    queryFn: async () => {
      const params = new URLSearchParams();
      if (!enabledOnly) params.set("enabledOnly", "false");
      const res = await fetch(`/api/chapters/${chapterId}/slide-definitions?${params}`);
      if (!res.ok) throw new Error("Failed to fetch slide definitions");
      return res.json() as Promise<SlideDefinitionsResponse>;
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
      config?: Record<string, unknown>;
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
