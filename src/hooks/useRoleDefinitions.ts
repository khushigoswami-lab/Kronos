"use client";

import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";

/**
 * ApiError carries the HTTP status and parsed response body so callers can
 * branch on structured error data (e.g. the 409 conflict body returned by
 * slide-mappings: `{ error: "conflict", conflictSlide, owningRole }`).
 */
export class ApiError extends Error {
  readonly status: number;
  readonly body: unknown;
  constructor(message: string, status: number, body: unknown) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.body = body;
  }
}

export function isConflictError(err: unknown): err is ApiError {
  return err instanceof ApiError && err.status === 409;
}

export type SlideDisplayMode = "ROLE_TITLE" | "COMPANY_INFO" | "MEMBER_NAME" | "BLANK";

export interface SlideMapping {
  id: string;
  slideId: string;
  displayOrder: number;
  displayMode: SlideDisplayMode;
  templateKey?: string | null;
}

export interface RoleDefinition {
  id: string;
  chapterId: string;
  name: string;
  slug: string;
  allowMultiple: boolean;
  frequency: "WEEKLY" | "MONTHLY" | "TENURE";
  displayOrder: number;
  isActive: boolean;
  maxPerSlide: number;
  /** Hard overflow page cap; null = template default. */
  maxSlidePages: number | null;
  displayMode: SlideDisplayMode;
  assigneeCount: number;
  lastUpdated: string;
  slideMappings: SlideMapping[];
}

export function useRoleDefinitions(chapterId: string | null, options?: { includeInactive?: boolean }) {
  const includeInactive = options?.includeInactive ?? false;
  return useQuery({
    queryKey: ["role-definitions", chapterId, includeInactive],
    queryFn: async () => {
      const qs = includeInactive ? "?includeInactive=true" : "";
      const res = await fetch(`/api/chapters/${chapterId}/role-definitions${qs}`);
      if (!res.ok) throw new Error("Failed to fetch role definitions");
      return res.json() as Promise<{ data: RoleDefinition[] }>;
    },
    enabled: !!chapterId,
  });
}

export function useCreateRole(chapterId: string | null) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (data: {
      name: string;
      allowMultiple: boolean;
      frequency: string;
      maxPerSlide?: number;
      maxSlidePages?: number | null;
      displayMode?: SlideDisplayMode;
    }) => {
      const res = await fetch(`/api/chapters/${chapterId}/role-definitions`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      if (!res.ok) throw new Error("Failed to create role");
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["role-definitions", chapterId] });
    },
  });
}

export function useUpdateRole(chapterId: string | null) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      roleId,
      ...data
    }: {
      roleId: string;
      name?: string;
      allowMultiple?: boolean;
      frequency?: string;
      isActive?: boolean;
      maxPerSlide?: number;
      maxSlidePages?: number | null;
      displayMode?: SlideDisplayMode;
    }) => {
      const res = await fetch(`/api/chapters/${chapterId}/role-definitions/${roleId}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      if (!res.ok) throw new Error("Failed to update role");
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["role-definitions", chapterId] });
    },
  });
}

export const useUpdateRoleDefinition = useUpdateRole;

export function useDeleteRole(chapterId: string | null) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (roleId: string) => {
      const res = await fetch(`/api/chapters/${chapterId}/role-definitions/${roleId}`, {
        method: "DELETE",
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || "Failed to delete role");
      }
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["role-definitions", chapterId] });
      queryClient.invalidateQueries({ queryKey: ["designations", chapterId] });
    },
  });
}

export function useReorderRoles(chapterId: string | null) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (orderedIds: string[]) => {
      const res = await fetch(`/api/chapters/${chapterId}/role-definitions/reorder`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ orderedIds }),
      });
      if (!res.ok) throw new Error("Failed to reorder roles");
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["role-definitions", chapterId] });
    },
  });
}

export function useUpdateSlideMappings(chapterId: string | null) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ roleId, mappings }: { roleId: string; mappings: { slideId: string; displayOrder: number; displayMode?: SlideDisplayMode }[] }) => {
      const res = await fetch(`/api/chapters/${chapterId}/role-definitions/${roleId}/slide-mappings`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mappings }),
      });
      if (!res.ok) {
        let body: unknown = null;
        try {
          body = await res.json();
        } catch {
          // non-JSON error body (e.g. HTML error page) — leave body as null
        }
        const serverMessage = (body as { error?: string } | null)?.error;
        const message = serverMessage ?? `Failed to update slide mappings (${res.status})`;
        throw new ApiError(message, res.status, body);
      }
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["role-definitions", chapterId] });
    },
  });
}

export function useSeedMissingDefaultRoles(chapterId: string | null) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      const res = await fetch(`/api/chapters/${chapterId}/role-definitions/seed-missing`, {
        method: "POST",
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error((data as { error?: string }).error || "Failed to add missing default roles");
      }
      return res.json() as Promise<{ data: { added: number; slugs: string[] } }>;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["role-definitions", chapterId] });
    },
  });
}
