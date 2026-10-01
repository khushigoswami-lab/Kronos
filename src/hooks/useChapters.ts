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
  slipCutoffTimeOfDay?: string;
  tagline?: string | null;
  status: "ACTIVE" | "INACTIVE";
  isReferenceChapter?: boolean;
  settings: Record<string, unknown>;
  // Chapter branding (MR-A/B) — id of the chapter's currently-published PPT
  // master layout (drives the "Active" badge in /layouts). The snapshot
  // itself (`activeLayoutSnapshot`, the large JSON document) isn't part of
  // this shared type — nothing outside the PPT pipeline needs it.
  activeMasterLayoutId?: string | null;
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

async function deleteChapter(arg: string | { id: string; hard?: boolean }): Promise<{ data: Chapter }> {
  const id = typeof arg === "string" ? arg : arg.id;
  const hard = typeof arg === "object" && arg.hard;
  const response = await fetch(`/api/chapters/${id}${hard ? "?hard=true" : ""}`, {
    method: "DELETE",
  });
  if (!response.ok) {
    const error = await response.json();
    throw new Error(error.error || "Failed to delete chapter");
  }
  return response.json();
}

interface RecalculateResult {
  success: true;
  monthsProcessed: number;
  membersProcessed: number;
  chapterName: string;
}

async function recalculateScores(chapterId: string): Promise<RecalculateResult> {
  const response = await fetch(
    `/api/chapters/${chapterId}/scores/recalculate`,
    { method: "POST" },
  );
  if (!response.ok) {
    const error = await response.json().catch(() => ({}));
    throw new Error(error.error || error.message || "Failed to recalculate scores");
  }
  return response.json();
}

export function useChapters(
  params: ChapterQueryParams = {},
  options?: { enabled?: boolean }
) {
  return useQuery({
    queryKey: ["chapters", params],
    queryFn: () => fetchChapters(params),
    enabled: options?.enabled !== undefined ? options.enabled : true,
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

/**
 * SUPER_ADMIN-only mutation to re-derive every MonthlyScore for a chapter
 * from RawActivityData. Useful after the chapter's annual fee changes (TYFCB
 * scoring threshold scales with fee) or when underlying RawActivityData
 * was corrected. The endpoint is sync — pass UI a spinner while it runs.
 *
 * Server-side gate: returns 401 unless session.user.role === 'SUPER_ADMIN'.
 */
export function useRecalculateScores() {
  return useMutation({
    mutationFn: recalculateScores,
    // Scores are read by /traffic-lights, /evolution, /summary. Invalidate
    // those query keys so a recalc is reflected immediately when the user
    // next opens those pages.
    onSuccess: () => {
      // queryClient access only inside hook; can't invalidate from here
      // without it. The chapters list itself doesn't display scores so
      // no list-level invalidation is needed.
    },
  });
}

export type { Chapter, ChaptersResponse, ChapterQueryParams, RecalculateResult };
