"use client";

import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { CreateUserInput, UpdateUserInput } from "@/lib/validations/user";

interface User {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  role: "SUPER_ADMIN" | "CHAPTER_ADMIN";
  status: "ACTIVE" | "INACTIVE" | "PENDING";
  lastLoginAt: string | null;
  createdAt: string;
  chapter: {
    id: string;
    name: string;
  } | null;
}

interface UsersResponse {
  data: User[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

interface UserQueryParams {
  role?: "SUPER_ADMIN" | "CHAPTER_ADMIN";
  chapterId?: string;
  status?: "ACTIVE" | "INACTIVE" | "PENDING";
  search?: string;
  page?: number;
  limit?: number;
}

async function fetchUsers(params: UserQueryParams = {}): Promise<UsersResponse> {
  const searchParams = new URLSearchParams();
  if (params.role) searchParams.set("role", params.role);
  if (params.chapterId) searchParams.set("chapterId", params.chapterId);
  if (params.status) searchParams.set("status", params.status);
  if (params.search) searchParams.set("search", params.search);
  if (params.page) searchParams.set("page", params.page.toString());
  if (params.limit) searchParams.set("limit", params.limit.toString());

  const response = await fetch(`/api/users?${searchParams.toString()}`);
  if (!response.ok) {
    throw new Error("Failed to fetch users");
  }
  return response.json();
}

async function fetchUser(id: string): Promise<{ data: User }> {
  const response = await fetch(`/api/users/${id}`);
  if (!response.ok) {
    throw new Error("Failed to fetch user");
  }
  return response.json();
}

async function createUser(
  data: CreateUserInput
): Promise<{ data: User; tempPassword: string }> {
  const response = await fetch("/api/users", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
  });
  if (!response.ok) {
    const error = await response.json();
    throw new Error(error.error || "Failed to create user");
  }
  return response.json();
}

async function updateUser({
  id,
  data,
}: {
  id: string;
  data: UpdateUserInput;
}): Promise<{ data: User; newPassword?: string }> {
  const response = await fetch(`/api/users/${id}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
  });
  if (!response.ok) {
    const error = await response.json();
    throw new Error(error.error || "Failed to update user");
  }
  return response.json();
}

async function deleteUser(id: string): Promise<{ data: User }> {
  const response = await fetch(`/api/users/${id}`, {
    method: "DELETE",
  });
  if (!response.ok) {
    const error = await response.json();
    throw new Error(error.error || "Failed to delete user");
  }
  return response.json();
}

export function useUsers(params: UserQueryParams = {}) {
  return useQuery({
    queryKey: ["users", params],
    queryFn: () => fetchUsers(params),
  });
}

export function useUser(id: string) {
  return useQuery({
    queryKey: ["user", id],
    queryFn: () => fetchUser(id),
    enabled: !!id,
  });
}

export function useCreateUser() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: createUser,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["users"] });
    },
  });
}

export function useUpdateUser() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: updateUser,
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({ queryKey: ["users"] });
      queryClient.invalidateQueries({ queryKey: ["user", variables.id] });
    },
  });
}

export function useDeleteUser() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: deleteUser,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["users"] });
    },
  });
}

export type { User, UsersResponse, UserQueryParams };
