"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

export type AttendanceStatus = "PRESENT" | "ABSENT" | "SUB";

export interface AttendanceRow {
  memberId: string;
  name: string;
  company: string;
  phone?: string | null;
  status: AttendanceStatus;
}

export interface AttendanceData {
  meetingDate: string;
  summary: { present: number; absent: number; substitute: number; total: number };
  rows: AttendanceRow[];
}

export function useAttendance(chapterId: string | null, meetingDate: string | null) {
  return useQuery({
    queryKey: ["attendance", chapterId, meetingDate],
    queryFn: async () => {
      const res = await fetch(
        `/api/chapters/${chapterId}/attendance?meetingDate=${meetingDate}`,
      );
      if (!res.ok) throw new Error("Failed to fetch attendance");
      return res.json() as Promise<AttendanceData>;
    },
    enabled: !!chapterId && !!meetingDate,
  });
}

export function useBulkUpdateAttendance(chapterId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (payload: {
      meetingDate: string;
      updates: { memberId: string; status: AttendanceStatus }[];
    }) => {
      const res = await fetch(`/api/chapters/${chapterId}/attendance`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || "Failed to update attendance");
      }
      return res.json();
    },
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({
        queryKey: ["attendance", chapterId, variables.meetingDate],
      });
    },
  });
}
