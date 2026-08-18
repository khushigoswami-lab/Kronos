"use client";

import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useUpdateMember } from "@/hooks/useMembers";

export interface DropOffMonth {
  month: string;
  joined: number;
  dropped: number;
}

export interface DropOffMemberRow {
  id: string;
  name: string;
  company: string;
  status: string;
  droppedAt?: string | null;
  joinDate?: string | null;
  connectedById: string | null;
  connectedByName: string | null;
}

export interface DropOffData {
  summary: {
    active: number;
    onLeave: number;
    joinedTotal: number;
    droppedTotal: number;
    netTotal: number;
  };
  byMonth: DropOffMonth[];
  droppedMembers: DropOffMemberRow[];
  recentJoined: DropOffMemberRow[];
  activeMembers: { id: string; name: string }[];
}

async function fetchDropOff(chapterId: string): Promise<DropOffData> {
  const response = await fetch(`/api/chapters/${chapterId}/drop-off`);
  if (!response.ok) {
    throw new Error("Failed to fetch drop-off data");
  }
  return response.json();
}

export function useDropOff(chapterId: string | null | undefined) {
  return useQuery({
    queryKey: ["drop-off", chapterId],
    queryFn: () => fetchDropOff(chapterId as string),
    enabled: !!chapterId,
  });
}

/**
 * Sets (or clears) the "connected by" member for a given member and
 * refreshes the drop-off query so the lists update in place.
 */
export function useSetConnectedBy(chapterId: string | null | undefined) {
  const queryClient = useQueryClient();
  const updateMember = useUpdateMember();

  return useMutation({
    mutationFn: (args: { memberId: string; connectedByMemberId: string | null }) =>
      updateMember.mutateAsync({
        chapterId: chapterId as string,
        id: args.memberId,
        data: { connectedByMemberId: args.connectedByMemberId },
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["drop-off", chapterId] });
    },
  });
}
