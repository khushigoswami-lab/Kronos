"use client";

import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";

interface ProfileSubmission {
  id: string;
  memberId: string;
  submittedData: Record<string, unknown>;
  status: "PENDING" | "APPROVED" | "REJECTED";
  reviewedBy: string | null;
  reviewer: { id: string; firstName: string; lastName: string } | null;
  reviewedAt: string | null;
  rejectReason: string | null;
  submittedAt: string;
  member: {
    id: string;
    firstName: string;
    lastName: string;
    company: string;
  };
}

type ReviewResponse = { error?: string; fields?: unknown } | null;

/** A failed review. `fields` names the submission fields the server refused (e.g. media owned by someone else). */
export class ReviewError extends Error {
  constructor(message: string, readonly fields: string[] = []) {
    super(message);
    this.name = "ReviewError";
  }
}

async function readReviewResponse(res: Response): Promise<ReviewResponse> {
  const text = await res.text();
  if (!text.trim()) return null;
  try {
    return JSON.parse(text) as ReviewResponse;
  } catch {
    return null;
  }
}

export function useProfileSubmissions(chapterId: string | null, status?: string) {
  return useQuery({
    queryKey: ["profile-submissions", chapterId, status],
    queryFn: async () => {
      const params = new URLSearchParams();
      if (status) params.set("status", status);
      const res = await fetch(`/api/chapters/${chapterId}/profile-submissions?${params}`);
      if (!res.ok) throw new Error("Failed to fetch submissions");
      return res.json() as Promise<{ data: ProfileSubmission[]; pendingCount: number }>;
    },
    enabled: !!chapterId,
  });
}

export function useProfileSubmission(chapterId: string | null, id: string | null) {
  return useQuery({
    queryKey: ["profile-submission", chapterId, id],
    queryFn: async () => {
      const res = await fetch(`/api/chapters/${chapterId}/profile-submissions/${id}`);
      if (!res.ok) throw new Error("Failed to fetch submission");
      return res.json() as Promise<{ data: ProfileSubmission; currentProfile: any }>;
    },
    enabled: !!chapterId && !!id,
  });
}

export function useReviewSubmission() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ chapterId, id, action, rejectReason }: {
      chapterId: string; id: string; action: "approve" | "reject"; rejectReason?: string;
    }) => {
      const res = await fetch(`/api/chapters/${chapterId}/profile-submissions/${id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, rejectReason }),
      });
      const data = await readReviewResponse(res);
      if (!res.ok) {
        const fields = Array.isArray(data?.fields)
          ? data.fields.filter((field): field is string => typeof field === "string")
          : [];
        throw new ReviewError(data?.error || `Review failed (HTTP ${res.status})`, fields);
      }
      if (!data) {
        throw new Error(`Review returned an empty or invalid response (HTTP ${res.status})`);
      }
      return data;
    },
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({ queryKey: ["profile-submissions", variables.chapterId] });
      queryClient.invalidateQueries({ queryKey: ["profile-submission", variables.chapterId, variables.id] });
    },
  });
}

export type { ProfileSubmission };
