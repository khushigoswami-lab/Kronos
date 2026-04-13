"use client";

import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { ChapterRole } from "@prisma/client";

interface MemberInfo {
  id: string;
  firstName: string;
  lastName: string;
  company: string;
  category: string;
}

export interface Designation {
  id: string;
  chapterId: string;
  memberId: string;
  role: ChapterRole;
  isPrimary: boolean;
  order: number;
  member: MemberInfo;
}

interface DesignationsResponse {
  data: Designation[];
  byRole: Record<string, Designation[]>;
}

export function useDesignations(chapterId: string | null) {
  return useQuery({
    queryKey: ["designations", chapterId],
    queryFn: async () => {
      const res = await fetch(`/api/chapters/${chapterId}/designations`);
      if (!res.ok) throw new Error("Failed to fetch designations");
      return res.json() as Promise<DesignationsResponse>;
    },
    enabled: !!chapterId,
  });
}

export function useSaveDesignations() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      chapterId,
      assignments,
    }: {
      chapterId: string;
      assignments: { memberId: string; role: ChapterRole; isPrimary: boolean }[];
    }) => {
      const res = await fetch(`/api/chapters/${chapterId}/designations`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ assignments }),
      });
      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || "Failed to save designations");
      }
      return res.json();
    },
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({ queryKey: ["designations", variables.chapterId] });
    },
  });
}

// Role display info
export const ROLE_CONFIG: Record<
  ChapterRole,
  { label: string; description: string; allowMultiple: boolean; group: "leadership" | "team" | "support" }
> = {
  PRESIDENT: { label: "President", description: "Chapter president", allowMultiple: false, group: "leadership" },
  VICE_PRESIDENT: { label: "Vice President", description: "Chapter vice president", allowMultiple: false, group: "leadership" },
  SECRETARY_TREASURER: { label: "Secretary / Treasurer", description: "Chapter secretary and treasurer", allowMultiple: false, group: "leadership" },
  LVH: { label: "LVH", description: "Lunch / Venue Host", allowMultiple: true, group: "team" },
  VISITOR_HOST: { label: "Visitor Host", description: "Visitor host team members", allowMultiple: true, group: "team" },
  MEMBERSHIP_COMMITTEE: { label: "Membership Committee", description: "Membership committee members", allowMultiple: true, group: "team" },
  EXTENDED_LT: { label: "Extended LT", description: "Extended leadership team", allowMultiple: true, group: "team" },
  MENTOR_COORDINATOR: { label: "Mentor Coordinator", description: "Coordinates mentoring program", allowMultiple: false, group: "support" },
  MENTOR: { label: "Mentor", description: "Chapter mentors", allowMultiple: true, group: "support" },
};

export const ROLE_GROUPS = [
  { key: "leadership" as const, label: "Leadership Team", roles: ["PRESIDENT", "VICE_PRESIDENT", "SECRETARY_TREASURER"] as ChapterRole[] },
  { key: "team" as const, label: "Teams & Committees", roles: ["LVH", "VISITOR_HOST", "MEMBERSHIP_COMMITTEE", "EXTENDED_LT"] as ChapterRole[] },
  { key: "support" as const, label: "Mentoring", roles: ["MENTOR_COORDINATOR", "MENTOR"] as ChapterRole[] },
];
