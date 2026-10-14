"use client";

import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { CreateMemberInput, UpdateMemberInput } from "@/lib/validations/member";

interface Member {
  id: string;
  chapterId: string;
  firstName: string;
  lastName: string;
  email: string;
  company: string;
  category: string;
  phone?: string | null;
  designations?: { roleDefinitionId: string }[];
  joinDate: string;
  status: "ACTIVE" | "INACTIVE" | "ON_LEAVE";
  removedByAdminAt: string | null;
  removedByAdminReason: string | null;
  bniConnectId: string | null;
  createdAt: string;
  updatedAt: string;
}

interface MemberWithScores extends Member {
  monthlyScores?: {
    id: string;
    month: string;
    totalScore: number;
    colorStatus: string;
    attendanceScore: number;
    attendanceRate: number;
    oneToOneScore: number;
    oneToOnePerWeek: number;
    ceuScore: number;
    ceuPerWeek: number;
    referralScore: number;
    referralsPerWeek: number;
    tyfcbScore: number;
    tyfcbRatio: number;
    tyfcbValue?: number;
    membershipFee?: number;
    currency?: string;
    visitorScore: number;
    visitorCount: number;
    sponsorScore: number;
    sponsorCount: number;
    calculatedAt: string;
    scoringRulesVersion: string;
  }[];
}

interface MembersResponse {
  data: Member[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

interface MemberQueryParams {
  status?: "ACTIVE" | "INACTIVE" | "ON_LEAVE";
  search?: string;
  page?: number;
  limit?: number;
}

async function fetchMembers(
  chapterId: string,
  params: MemberQueryParams = {}
): Promise<MembersResponse> {
  const searchParams = new URLSearchParams();
  if (params.status) searchParams.set("status", params.status);
  if (params.search) searchParams.set("search", params.search);
  if (params.page) searchParams.set("page", params.page.toString());
  if (params.limit) searchParams.set("limit", params.limit.toString());

  const response = await fetch(
    `/api/chapters/${chapterId}/members?${searchParams.toString()}`
  );
  if (!response.ok) {
    throw new Error("Failed to fetch members");
  }
  return response.json();
}

async function fetchMember(
  chapterId: string,
  id: string
): Promise<{ data: MemberWithScores }> {
  const response = await fetch(`/api/chapters/${chapterId}/members/${id}`);
  if (!response.ok) {
    throw new Error("Failed to fetch member");
  }
  return response.json();
}

async function createMember({
  chapterId,
  data,
}: {
  chapterId: string;
  data: CreateMemberInput;
}): Promise<{ data: Member }> {
  const response = await fetch(`/api/chapters/${chapterId}/members`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
  });
  if (!response.ok) {
    const error = await response.json();
    throw new Error(error.error || "Failed to create member");
  }
  return response.json();
}

async function updateMember({
  chapterId,
  id,
  data,
}: {
  chapterId: string;
  id: string;
  data: UpdateMemberInput;
}): Promise<{ data: Member }> {
  const response = await fetch(`/api/chapters/${chapterId}/members/${id}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
  });
  if (!response.ok) {
    const error = await response.json();
    throw new Error(error.error || "Failed to update member");
  }
  return response.json();
}

async function deleteMember({
  chapterId,
  id,
}: {
  chapterId: string;
  id: string;
}): Promise<{ data: Member }> {
  const response = await fetch(`/api/chapters/${chapterId}/members/${id}`, {
    method: "DELETE",
  });
  if (!response.ok) {
    const error = await response.json();
    throw new Error(error.error || "Failed to delete member");
  }
  return response.json();
}

export function useMembers(chapterId: string | null, params: MemberQueryParams = {}) {
  return useQuery({
    queryKey: ["members", chapterId, params],
    queryFn: () => fetchMembers(chapterId!, params),
    enabled: !!chapterId,
  });
}

export function useMember(chapterId: string | null, id: string | null) {
  return useQuery({
    queryKey: ["member", chapterId, id],
    queryFn: () => fetchMember(chapterId!, id!),
    enabled: !!chapterId && !!id,
  });
}

export function useCreateMember() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: createMember,
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({ queryKey: ["members", variables.chapterId] });
    },
  });
}

export function useUpdateMember() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: updateMember,
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({ queryKey: ["members", variables.chapterId] });
      queryClient.invalidateQueries({
        queryKey: ["member", variables.chapterId, variables.id],
      });
    },
  });
}

export function useDeleteMember() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: deleteMember,
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({ queryKey: ["members", variables.chapterId] });
    },
  });
}

export type MemberRemovalInput = { action: "remove"; reason: string } | { action: "undo" };

export function useMemberRemoval() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ chapterId, id, data }: { chapterId: string; id: string; data: MemberRemovalInput }): Promise<{ data: Member }> => {
      const response = await fetch(`/api/chapters/${chapterId}/members/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || "Failed to change member removal");
      return body;
    },
    onSuccess: async (_, variables) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["members", variables.chapterId] }),
        queryClient.invalidateQueries({ queryKey: ["member", variables.chapterId, variables.id] }),
      ]);
    },
  });
}

export type { Member, MemberWithScores, MembersResponse, MemberQueryParams };
