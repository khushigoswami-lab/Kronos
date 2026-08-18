"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

// ── Types ────────────────────────────────────────────────────────────────────

export interface ShowrunnerSummary {
  members: {
    active: number;
    onLeave: number;
    inactive: number;
    total: number;
  };
  attendance: {
    latestMeetingDate: string | null;
    absences: number;
    subs: number;
    recordsCount: number;
  };
  profileSubmissions: { pending: number };
  scripts: { count: number };
  todos: { open: number; total: number };
  seating: { published: boolean };
  lastDeck: { slidesCount: number; generatedAt: string } | null;
  nextMeetingDate: string;
}

export type MeetingBuildStatus = "PLANNED" | "BUILDING" | "READY" | "REVIEWED";

export interface MeetingBuild {
  id: string;
  meetingDate: string;
  status: MeetingBuildStatus;
  startedBy: string | null;
  startedAt: string | null;
  readyBy: string | null;
  readyAt: string | null;
  reviewedBy: string | null;
  reviewedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export type ProposalStatus = "PENDING" | "APPROVED" | "REJECTED";
export type ProposalTargetType = "PRESIDENT_TODO" | "MEETING_SCRIPT";

export interface PresidentUpdateProposal {
  id: string;
  targetType: ProposalTargetType;
  targetId: string | null;
  title: string;
  description: string | null;
  suggestedChanges: {
    action: "create" | "update" | "complete" | "uncomplete";
    title?: string;
    notes?: string | null;
    visibility?: "ALL_MEMBERS" | "ROLE_HOLDERS";
    content?: string;
  };
  status: ProposalStatus;
  submittedBy: string | null;
  submittedAt: string;
  reviewedBy: string | null;
  reviewedAt: string | null;
  reviewNote: string | null;
}

export interface ShowrunnerSummaryResponse {
  data: ShowrunnerSummary;
  canManage: boolean;
  isPresident: boolean;
}

export interface MeetingBuildsResponse {
  data: MeetingBuild[];
  canManage: boolean;
  isPresident: boolean;
}

export interface PresidentUpdatesResponse {
  data: PresidentUpdateProposal[];
  canManage: boolean;
  isPresident: boolean;
}

async function apiFetch<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, init);
  if (!response.ok) {
    const error = await response.json().catch(() => ({}));
    throw new Error(error.error || "Request failed");
  }
  return response.json();
}

// ── Meeting overview summary ─────────────────────────────────────────────────

export function useShowrunnerSummary(chapterId: string | null | undefined) {
  return useQuery({
    queryKey: ["showrunner-summary", chapterId],
    queryFn: () =>
      apiFetch<ShowrunnerSummaryResponse>(
        `/api/chapters/${chapterId}/showrunner/summary`,
      ),
    enabled: !!chapterId,
  });
}

// ── Meeting builds ───────────────────────────────────────────────────────────

export function useMeetingBuilds(chapterId: string | null | undefined) {
  return useQuery({
    queryKey: ["meeting-builds", chapterId],
    queryFn: () =>
      apiFetch<MeetingBuildsResponse>(`/api/chapters/${chapterId}/meeting-builds`),
    enabled: !!chapterId,
  });
}

export function useStartMeetingBuild(chapterId: string | null | undefined) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (meetingDate: string) =>
      apiFetch<{ data: MeetingBuild }>(`/api/chapters/${chapterId}/meeting-builds`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ meetingDate }),
      }),
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: ["meeting-builds", chapterId] }),
  });
}

export function useAdvanceMeetingBuild(chapterId: string | null | undefined) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (args: { buildId: string; status: "BUILDING" | "READY" | "REVIEWED" }) =>
      apiFetch<{ data: MeetingBuild }>(
        `/api/chapters/${chapterId}/meeting-builds/${args.buildId}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ status: args.status }),
        },
      ),
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: ["meeting-builds", chapterId] }),
  });
}

// ── President update proposals ───────────────────────────────────────────────

export function usePresidentUpdates(chapterId: string | null | undefined) {
  return useQuery({
    queryKey: ["president-updates", chapterId],
    queryFn: () =>
      apiFetch<PresidentUpdatesResponse>(
        `/api/chapters/${chapterId}/president-updates`,
      ),
    enabled: !!chapterId,
  });
}

export function useCreatePresidentUpdate(chapterId: string | null | undefined) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data: {
      targetType: ProposalTargetType;
      targetId?: string | null;
      title: string;
      description?: string | null;
      suggestedChanges: PresidentUpdateProposal["suggestedChanges"];
    }) =>
      apiFetch<{ data: PresidentUpdateProposal }>(
        `/api/chapters/${chapterId}/president-updates`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(data),
        },
      ),
    onSuccess: () =>
      queryClient.invalidateQueries({
        queryKey: ["president-updates", chapterId],
      }),
  });
}

export function useReviewPresidentUpdate(chapterId: string | null | undefined) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (args: {
      proposalId: string;
      status: "APPROVED" | "REJECTED";
      reviewNote?: string | null;
    }) =>
      apiFetch<{ data: PresidentUpdateProposal }>(
        `/api/chapters/${chapterId}/president-updates/${args.proposalId}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            status: args.status,
            reviewNote: args.reviewNote ?? null,
          }),
        },
      ),
    onSuccess: () =>
      queryClient.invalidateQueries({
        queryKey: ["president-updates", chapterId],
      }),
  });
}
