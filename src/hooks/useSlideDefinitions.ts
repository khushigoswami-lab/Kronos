"use client";

import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import type { MasterLayoutDocument } from "@/lib/ppt/master-layout";

export const SLIDE_PREVIEW_QUERY_KEY = "slide-preview";

export interface SlideDefinition {
  id: string;
  chapterId: string;
  slideKey: string;
  label: string;
  slideType: "STATIC" | "DATA_DRIVEN" | "DESIGNATION" | "RULES_BASED";
  section: string;
  templateKey: string;
  /** Chapter role mapping resolved by the owned server query; stored definition remains unchanged. */
  effectiveTemplateKey?: string | null;
  displayOrder: number;
  isEnabled: boolean;
  isCustom: boolean;
  isArchived?: boolean;
  archiveBatchId?: string | null;
  archivedAt?: string | null;
  config: Record<string, unknown>;
  statsConfigVersion?: number | null;
  /** Per-slide layout override — null means "inherit the chapter's active layout". */
  masterLayoutId: string | null;
  appliedLayoutSnapshot?: MasterLayoutDocument | null;
  copyOfSlideId?: string | null;
  copyOf?: { id: string; slideKey: string; label: string; section: string; displayOrder: number } | null;
  copies?: { id: string; slideKey: string; label: string; section: string; displayOrder: number }[];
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
  /** K1.1: true when the Slide Manager order changed since the deck that
   *  `numbering` was captured from. The numbers show "Out of date, generate
   *  to refresh" until the next generation. */
  numberingStale?: boolean;
}

export function useSlideDefinitions(chapterId: string | null, enabledOnly = false, includeCopies = false, includeArchived = false, enabled = true) {
  return useQuery({
    queryKey: ["slide-definitions", chapterId, enabledOnly, includeArchived],
    queryFn: async ({ signal }) => {
      const params = new URLSearchParams();
      if (!enabledOnly) params.set("enabledOnly", "false");
      if (includeArchived) params.set("includeArchived", "true");
      const res = await fetch(`/api/chapters/${chapterId}/slide-definitions?${params}`, { signal });
      if (!res.ok) throw new Error("Failed to fetch slide definitions");
      return res.json() as Promise<SlideDefinitionsResponse>;
    },
    enabled: !!chapterId && enabled,
    // READY can fail immediately offline; recover this stale read on reconnect.
    refetchOnReconnect: true,
    // Role and layout pickers cannot assign copies; Slide Manager explicitly requests inventory.
    select: (data: SlideDefinitionsResponse) => includeCopies ? data : { ...data, data: data.data.filter(slide => !slide.copyOfSlideId) },
  });
}

type SlideCreateErrorCode = "SLIDE_CREATE_CONFLICT" | "SLIDE_KEY_CONFLICT";

/** Only known server conflict codes may supply actionable create guidance. */
export class SlideCreateError extends Error {
  constructor(readonly code?: SlideCreateErrorCode) {
    super(code === "SLIDE_CREATE_CONFLICT"
      ? "Slides changed during creation. Keep your draft, reload slides and retry."
      : code === "SLIDE_KEY_CONFLICT"
        ? "A slide with this key already exists, including Deleted slides. Restore it or choose a different key."
        : "Failed to create slide");
    this.name = "SlideCreateError";
  }
}

export function useCreateSlide(chapterId: string | null) {
  const queryClient = useQueryClient();
  return useMutation({
    // A lost response can follow a committed POST. Retry only by user action.
    retry: false,
    mutationFn: async (data: {
      slideKey?: string;
      label: string;
      slideType: string;
      section: string;
      templateKey: string;
      displayOrder?: number;
      isEnabled?: boolean;
      config?: Record<string, unknown>;
    }) => {
      try {
        const res = await fetch(`/api/chapters/${chapterId}/slide-definitions`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(data),
        });
        if (!res.ok) {
          const body: unknown = await res.json().catch(() => null);
          const code = res.status === 409 && body !== null && typeof body === "object" && !Array.isArray(body)
            ? (body as Record<string, unknown>).code : undefined;
          // Never render arbitrary API error text, parser errors or internal exceptions.
          throw new SlideCreateError(code === "SLIDE_CREATE_CONFLICT" || code === "SLIDE_KEY_CONFLICT" ? code : undefined);
        }
        return await res.json();
      } catch (error) {
        throw error instanceof SlideCreateError ? error : new SlideCreateError();
      }
    },
    onSuccess: () => {
      return queryClient.invalidateQueries({ queryKey: ["slide-definitions", chapterId] });
    },
  });
}

export function useUpdateSlide(chapterId: string | null) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ slideId, deferInvalidation: _deferInvalidation, ...data }: { slideId: string; deferInvalidation?: boolean; expectedRevision?: number; label?: string; isEnabled?: boolean; section?: string; templateKey?: string; config?: Record<string, unknown>; masterLayoutId?: string | null; description?: string | null }) => {
      // This is a client batching option, never part of the API payload.
      void _deferInvalidation;
      let payload: Record<string, unknown> = data;
      if (data.description !== undefined) {
        // A note request carries the note and nothing else: never a cached config or layout field.
        const { description, ...rest } = data;
        if (Object.values(rest).some((value) => value !== undefined)) {
          throw new Error("A note update cannot carry other slide fields");
        }
        payload = { description };
      }
      const res = await fetch(`/api/chapters/${chapterId}/slide-definitions/${slideId}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!res.ok) { const body = await res.json(); const error = new Error(body.error || 'Failed to update slide') as Error & { status: number; code?: string }; error.status = res.status; error.code = body.code; throw error; }
      return res.json();
    },
    onSuccess: (_, variables) => {
      // Save batches section PUTs, then refreshes once after the final reorder.
      if (variables.deferInvalidation) return;
      // Await refresh, but a GET failure cannot turn a successful PUT into
      // a write failure (the toggle caller would roll back persisted state).
      return Promise.all([
        queryClient.invalidateQueries({ queryKey: ["slide-definitions", chapterId] }),
        queryClient.invalidateQueries({ queryKey: [SLIDE_PREVIEW_QUERY_KEY, chapterId] }),
      ]);
    },
  });
}

export function useDeleteSlide(chapterId: string | null) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (args: string | { slideId: string; deleteAllCopies?: boolean }) => {
      const slideId = typeof args === "string" ? args : args.slideId;
      const deleteAllCopies = typeof args === "object" && args.deleteAllCopies;
      const url = `/api/chapters/${chapterId}/slide-definitions/${slideId}${deleteAllCopies ? "?deleteAllCopies=true" : ""}`;
      const res = await fetch(url, {
        method: "DELETE",
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        const error = new Error(body.error || "Failed to delete slide") as Error & { code?: string; copies?: Array<{ id: string; label: string }> };
        error.code = body.code;
        error.copies = body.copies;
        throw error;
      }
      return body;
    },
    onSuccess: () => {
      return Promise.all([
        queryClient.invalidateQueries({ queryKey: ["slide-definitions", chapterId] }),
        queryClient.invalidateQueries({ queryKey: [SLIDE_PREVIEW_QUERY_KEY, chapterId] }),
      ]);
    },
  });
}

export function useRestoreSlides(chapterId: string | null) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (slideIds: string[]) => {
      const res = await fetch(`/api/chapters/${chapterId}/slide-definitions/restore`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ slideIds }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(body.error || "Failed to restore slides");
      }
      return body as { restoredSlideIds: string[]; data: SlideDefinition[] };
    },
    onSuccess: (result) => {
      // Restore is authoritative even if the follow-up GET fails. Refresh every
      // inventory variant without leaking archives into normal role/layout lists.
      for (const [key, current] of queryClient.getQueriesData<SlideDefinitionsResponse>({ queryKey: ["slide-definitions", chapterId] })) {
        if (!current) continue;
        const rows = new Map(current.data.map(slide => [slide.id, slide]));
        for (const slide of result.data ?? []) {
          if (key[2] === true && !slide.isEnabled) rows.delete(slide.id);
          else rows.set(slide.id, { ...rows.get(slide.id), ...slide });
        }
        const data = [...rows.values()].sort((a, b) => a.displayOrder - b.displayOrder);
        queryClient.setQueryData(key, { ...current, data, sections: [...new Set(data.map(slide => slide.section))] });
      }
      return Promise.all([
        queryClient.invalidateQueries({ queryKey: ["slide-definitions", chapterId] }),
        queryClient.invalidateQueries({ queryKey: [SLIDE_PREVIEW_QUERY_KEY, chapterId] }),
      ]);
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
      return Promise.all([
        // Order Save clears its draft only after this authoritative refresh.
        // Unlike ordinary mutations, refresh failure must reach that caller.
        queryClient.invalidateQueries({ queryKey: ["slide-definitions", chapterId] }, { throwOnError: true }),
        queryClient.invalidateQueries({ queryKey: [SLIDE_PREVIEW_QUERY_KEY, chapterId] }),
      ]);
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
      if (!res.ok) { const body = await res.json(); throw new Error(body.error || 'This slide could not be used again.'); }
      return res.json();
    },
    onSuccess: () => {
      return queryClient.invalidateQueries({ queryKey: ["slide-definitions", chapterId] });
    },
  });
}

export async function fetchSlidePreview(chapterId: string, slideKey: string, page = 1): Promise<string> {
  const pageParam = page > 1 ? `&page=${page}` : "";
  const res = await fetch(
    `/api/ppt/preview-slide/${encodeURIComponent(slideKey)}?chapterId=${encodeURIComponent(chapterId)}${pageParam}`,
  );
  if (!res.ok) {
    const body = await res.text().catch(() => `HTTP ${res.status}`);
    throw new Error(body || `HTTP ${res.status}`);
  }
  const blob = await res.blob();
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}

export function useSlidePreview(chapterId: string | null, slideKey: string | null, enabled: boolean, page = 1) {
  return useQuery({
    queryKey: [SLIDE_PREVIEW_QUERY_KEY, chapterId, slideKey, page],
    queryFn: () => fetchSlidePreview(chapterId!, slideKey!, page),
    enabled: enabled && !!chapterId && !!slideKey,
    staleTime: Infinity,
    gcTime: 10 * 60 * 1000,
    retry: 1,
  });
}
