"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

export interface MeetingScript {
  id: string;
  title: string;
  content: string;
  createdAt: string;
  updatedAt: string;
  createdBy: string | null;
  updatedBy: string | null;
}

export interface PresidentTodo {
  id: string;
  title: string;
  notes: string | null;
  visibility: "ALL_MEMBERS" | "ROLE_HOLDERS";
  isCompleted: boolean;
  completedAt: string | null;
  completedBy: string | null;
  displayOrder: number;
  createdAt: string;
  updatedAt: string;
}

export interface PresidentTodosResponse {
  data: PresidentTodo[];
  canManage: boolean;
}

async function apiFetch<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, init);
  if (!response.ok) {
    const error = await response.json().catch(() => ({}));
    throw new Error(error.error || "Request failed");
  }
  return response.json();
}

// ── Meeting scripts ─────────────────────────────────────────────────────────

export function useMeetingScripts(chapterId: string | null | undefined) {
  return useQuery({
    queryKey: ["meeting-scripts", chapterId],
    queryFn: () =>
      apiFetch<{ data: MeetingScript[] }>(`/api/chapters/${chapterId}/meeting-scripts`),
    enabled: !!chapterId,
  });
}

export function useCreateMeetingScript(chapterId: string | null | undefined) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data: { title: string; content: string }) =>
      apiFetch<{ data: MeetingScript }>(
        `/api/chapters/${chapterId}/meeting-scripts`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(data),
        },
      ),
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: ["meeting-scripts", chapterId] }),
  });
}

export function useUpdateMeetingScript(chapterId: string | null | undefined) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (args: { scriptId: string; data: { title?: string; content?: string } }) =>
      apiFetch<{ data: MeetingScript }>(
        `/api/chapters/${chapterId}/meeting-scripts/${args.scriptId}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(args.data),
        },
      ),
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: ["meeting-scripts", chapterId] }),
  });
}

export function useDeleteMeetingScript(chapterId: string | null | undefined) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (scriptId: string) =>
      apiFetch<{ ok: boolean }>(
        `/api/chapters/${chapterId}/meeting-scripts/${scriptId}`,
        { method: "DELETE" },
      ),
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: ["meeting-scripts", chapterId] }),
  });
}

// ── President to-dos ────────────────────────────────────────────────────────

export function usePresidentTodos(chapterId: string | null | undefined) {
  return useQuery({
    queryKey: ["president-todos", chapterId],
    queryFn: () =>
      apiFetch<PresidentTodosResponse>(`/api/chapters/${chapterId}/president-todos`),
    enabled: !!chapterId,
  });
}

export function useCreatePresidentTodo(chapterId: string | null | undefined) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data: {
      title: string;
      notes?: string | null;
      visibility?: "ALL_MEMBERS" | "ROLE_HOLDERS";
    }) =>
      apiFetch<{ data: PresidentTodo }>(
        `/api/chapters/${chapterId}/president-todos`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(data),
        },
      ),
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: ["president-todos", chapterId] }),
  });
}

export function useUpdatePresidentTodo(chapterId: string | null | undefined) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (args: {
      todoId: string;
      data: {
        title?: string;
        notes?: string | null;
        visibility?: "ALL_MEMBERS" | "ROLE_HOLDERS";
        isCompleted?: boolean;
      };
    }) =>
      apiFetch<{ data: PresidentTodo }>(
        `/api/chapters/${chapterId}/president-todos/${args.todoId}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(args.data),
        },
      ),
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: ["president-todos", chapterId] }),
  });
}

export function useDeletePresidentTodo(chapterId: string | null | undefined) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (todoId: string) =>
      apiFetch<{ ok: boolean }>(
        `/api/chapters/${chapterId}/president-todos/${todoId}`,
        { method: "DELETE" },
      ),
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: ["president-todos", chapterId] }),
  });
}
