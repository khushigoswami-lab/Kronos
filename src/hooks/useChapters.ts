"use client";

import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { CreateChapterInput, UpdateChapterInput } from "@/lib/validations/chapter";

interface ChapterUser {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  role: string;
  status: string;
  lastLoginAt: string | null;
}

type MeetingDay = "SUNDAY" | "MONDAY" | "TUESDAY" | "WEDNESDAY" | "THURSDAY" | "FRIDAY" | "SATURDAY";

interface Chapter {
  id: string;
  name: string;
  slug: string;
  membershipFee: number;
  currency: string;
  timezone: string;
  meetingDay: MeetingDay;
  status: "ACTIVE" | "INACTIVE";
  settings: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
  _count: {
    members: number;
    users: number;
  };
  users?: ChapterUser[];
}

interface ChaptersResponse {
  data: Chapter[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

interface ChapterQueryParams {
  status?: "ACTIVE" | "INACTIVE";
  search?: string;
  page?: number;
  limit?: number;
}

async function fetchChapters(params: ChapterQueryParams = {}): Promise<ChaptersResponse> {
  const searchParams = new URLSearchParams();
  if (params.status) searchParams.set("status", params.status);
  if (params.search) searchParams.set("search", params.search);
  if (params.page) searchParams.set("page", params.page.toString());
  if (params.limit) searchParams.set("limit", params.limit.toString());

  const response = await fetch(`/api/chapters?${searchParams.toString()}`);
  if (!response.ok) {
    throw new Error("Failed to fetch chapters");
  }
  return response.json();
}

async function fetchChapter(id: string): Promise<{ data: Chapter }> {
  const response = await fetch(`/api/chapters/${id}`);
  if (!response.ok) {
    throw new Error("Failed to fetch chapter");
  }
  return response.json();
}

async function createChapter(data: CreateChapterInput): Promise<{ data: Chapter }> {
  const response = await fetch("/api/chapters", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
  });
  if (!response.ok) {
    const error = await response.json();
    throw new Error(error.error || "Failed to create chapter");
  }
  return response.json();
}

async function updateChapter({ id, data }: { id: string; data: UpdateChapterInput }): Promise<{ data: Chapter }> {
  const response = await fetch(`/api/chapters/${id}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
  });
  if (!response.ok) {
    const error = await response.json();
    throw new Error(error.error || "Failed to update chapter");
  }
  return response.json();
}

async function deleteChapter(id: string): Promise<{ data: Chapter }> {
  const response = await fetch(`/api/chapters/${id}`, {
    method: "DELETE",
  });
  if (!response.ok) {
    const error = await response.json();
    throw new Error(error.error || "Failed to delete chapter");
  }
  return response.json();
}

export function useChapters(params: ChapterQueryParams = {}) {
  return useQuery({
    queryKey: ["chapters", params],
    queryFn: () => fetchChapters(params),
  });
}

export function useChapter(id: string) {
  return useQuery({
    queryKey: ["chapter", id],
    queryFn: () => fetchChapter(id),
    enabled: !!id,
  });
}

export function useCreateChapter() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: createChapter,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["chapters"] });
    },
  });
}

export function useUpdateChapter() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: updateChapter,
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({ queryKey: ["chapters"] });
      queryClient.invalidateQueries({ queryKey: ["chapter", variables.id] });
    },
  });
}

export function useDeleteChapter() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: deleteChapter,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["chapters"] });
    },
  });
}

export type { Chapter, ChaptersResponse, ChapterQueryParams };
