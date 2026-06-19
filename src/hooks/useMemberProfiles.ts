"use client";

import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";

interface MemberProfile {
  id: string;
  memberId: string;
  profileToken: string;
  displayFirstName: string | null;
  displayLastName: string | null;
  companyName: string | null;
  member: {
    id: string;
    firstName: string;
    lastName: string;
    email: string;
    company: string;
    category: string;
    status: string;
  };
  _count: {
    submissions: number;
  };
}

// Fetch all profiles for a chapter
async function fetchProfiles(chapterId: string): Promise<{ data: MemberProfile[] }> {
  const res = await fetch(`/api/chapters/${chapterId}/profiles`);
  if (!res.ok) throw new Error("Failed to fetch profiles");
  return res.json();
}

// Generate profile links for all members
async function generateProfiles(chapterId: string): Promise<{ data: MemberProfile[]; message: string }> {
  const res = await fetch(`/api/chapters/${chapterId}/profiles`, { method: "POST" });
  if (!res.ok) {
    const err = await res.json();
    throw new Error(err.error || "Failed to generate profiles");
  }
  return res.json();
}

// Hooks
export function useMemberProfiles(chapterId: string | null) {
  return useQuery({
    queryKey: ["profiles", chapterId],
    queryFn: () => fetchProfiles(chapterId!),
    enabled: !!chapterId,
  });
}

export function useGenerateProfiles() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: generateProfiles,
    onSuccess: (_, chapterId) => {
      queryClient.invalidateQueries({ queryKey: ["profiles", chapterId] });
    },
  });
}

export type { MemberProfile };
