"use client";

import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import type { CreateLtUserInput, UpdateLtUserInput } from "@/lib/validations/lt-user";

export interface LTUserDesignation {
  id: string;
  roleDefinitionId: string;
  name: string;
  slug: string;
  title?: string | null;
}

export interface LTUserMember {
  id: string;
  name: string;
  company: string;
  category: string;
  phone?: string | null;
  designations: LTUserDesignation[];
}

export interface LTUser {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  role: "LT_MEMBER";
  status: "ACTIVE" | "INACTIVE" | "PENDING";
  lastLoginAt: string | null;
  createdAt: string;
  memberId: string | null;
  allowedPages?: string[];
  member: LTUserMember | null;
}

export function useLTUsers(chapterId: string | null | undefined) {
  return useQuery<{ data: LTUser[] }>({
    queryKey: ["lt-users", chapterId],
    queryFn: async () => {
      if (!chapterId) return { data: [] };
      const res = await fetch(`/api/chapters/${chapterId}/lt-users`);
      if (!res.ok) {
        const error = await res.json().catch(() => ({}));
        throw new Error(error.error || "Failed to fetch LT users");
      }
      return res.json();
    },
    enabled: Boolean(chapterId),
  });
}

export function useCreateLTUser(chapterId: string | null | undefined) {
  const queryClient = useQueryClient();

  return useMutation<
    { data: Partial<LTUser>; tempPassword?: string; message?: string },
    Error,
    CreateLtUserInput
  >({
    mutationFn: async (input) => {
      if (!chapterId) throw new Error("No chapter selected");
      const res = await fetch(`/api/chapters/${chapterId}/lt-users`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(input),
      });

      if (!res.ok) {
        const error = await res.json().catch(() => ({}));
        throw new Error(error.error || "Failed to create LT user");
      }

      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["lt-users", chapterId] });
      queryClient.invalidateQueries({ queryKey: ["designations", chapterId] });
      queryClient.invalidateQueries({ queryKey: ["members", chapterId] });
    },
  });
}

export function useUpdateLTUser(chapterId: string | null | undefined) {
  const queryClient = useQueryClient();

  return useMutation<
    { data: Partial<LTUser>; message?: string },
    Error,
    { userId: string; input: UpdateLtUserInput }
  >({
    mutationFn: async ({ userId, input }) => {
      if (!chapterId) throw new Error("No chapter selected");
      const res = await fetch(`/api/chapters/${chapterId}/lt-users/${userId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(input),
      });

      if (!res.ok) {
        const error = await res.json().catch(() => ({}));
        throw new Error(error.error || "Failed to update LT user");
      }

      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["lt-users", chapterId] });
      queryClient.invalidateQueries({ queryKey: ["designations", chapterId] });
    },
  });
}

export function useResetLTPassword(chapterId: string | null | undefined) {
  const queryClient = useQueryClient();

  return useMutation<
    { ok: boolean; tempPassword: string; message: string },
    Error,
    { userId: string; password?: string }
  >({
    mutationFn: async ({ userId, password }) => {
      if (!chapterId) throw new Error("No chapter selected");
      const res = await fetch(
        `/api/chapters/${chapterId}/lt-users/${userId}/reset-password`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ password }),
        },
      );

      if (!res.ok) {
        const error = await res.json().catch(() => ({}));
        throw new Error(error.error || "Failed to reset password");
      }

      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["lt-users", chapterId] });
    },
  });
}

export function useDeleteLTUser(chapterId: string | null | undefined) {
  const queryClient = useQueryClient();

  return useMutation<{ ok: boolean; message: string }, Error, string>({
    mutationFn: async (userId) => {
      if (!chapterId) throw new Error("No chapter selected");
      const res = await fetch(`/api/chapters/${chapterId}/lt-users/${userId}`, {
        method: "DELETE",
      });

      if (!res.ok) {
        const error = await res.json().catch(() => ({}));
        throw new Error(error.error || "Failed to delete LT account");
      }

      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["lt-users", chapterId] });
    },
  });
}
