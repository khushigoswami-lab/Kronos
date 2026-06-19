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
      if (!res.ok) { const data = await res.json(); throw new Error(data.error || "Review failed"); }
      return res.json();
    },
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({ queryKey: ["profile-submissions", variables.chapterId] });
      queryClient.invalidateQueries({ queryKey: ["profile-submission", variables.chapterId, variables.id] });
    },
  });
}

export type { ProfileSubmission };
