"use client";

import { useQuery } from "@tanstack/react-query";

export type MeetingRegistrationResponse = "ATTENDING" | "MAYBE" | "NOT_ATTENDING";

export interface MeetingRegistrationMemberRow {
  memberId: string;
  name: string;
  company: string;
  response: MeetingRegistrationResponse | null;
  submittedAt: string | null;
}

export interface MeetingRegistrationData {
  meetingDate: string;
  chapterName: string;
  publicFormUrl: string;
  summary: {
    totalMembers: number;
    totalResponses: number;
    attending: number;
    maybe: number;
    notAttending: number;
    noResponse: number;
  };
  members: MeetingRegistrationMemberRow[];
}

export function useMeetingRegistrations(
  chapterId: string | null,
  meetingDate: string | null,
) {
  return useQuery({
    queryKey: ["meeting-registrations", chapterId, meetingDate],
    queryFn: async () => {
      const res = await fetch(
        `/api/chapters/${chapterId}/meeting-registrations?meetingDate=${meetingDate}`,
      );
      if (!res.ok) throw new Error("Failed to fetch meeting registrations");
      return res.json() as Promise<MeetingRegistrationData>;
    },
    enabled: !!chapterId && !!meetingDate,
    refetchInterval: 30_000,
  });
}
