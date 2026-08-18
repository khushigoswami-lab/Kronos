"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { PostMeetingReport } from "@/lib/reports/post-meeting-report";

export interface PostMeetingCompletion {
  id: string;
  completedBy: string;
  completedAt: string;
  reportGeneratedAt: string | null;
}

export interface PostMeetingReportData {
  report: PostMeetingReport;
  completion: PostMeetingCompletion | null;
  canManage: boolean;
}

export function usePostMeetingReport(
  chapterId: string | null,
  meetingDate: string | null,
) {
  return useQuery({
    queryKey: ["post-meeting-report", chapterId, meetingDate],
    queryFn: async () => {
      const res = await fetch(
        `/api/chapters/${chapterId}/meetings/reports?meetingDate=${meetingDate}`,
      );
      if (!res.ok) throw new Error("Failed to fetch post-meeting report");
      return res.json() as Promise<PostMeetingReportData>;
    },
    enabled: !!chapterId && !!meetingDate,
  });
}

export function useCompleteMeeting(chapterId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (meetingDate: string) => {
      const res = await fetch(`/api/chapters/${chapterId}/meetings/complete`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ meetingDate }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || "Failed to mark meeting complete");
      }
      return res.json();
    },
    onSuccess: (_, meetingDate) => {
      queryClient.invalidateQueries({
        queryKey: ["post-meeting-report", chapterId, meetingDate],
      });
    },
  });
}
