"use client";

import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { CreateActivityDataInput } from "@/lib/validations/activity-data";

interface Member {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
}

interface ActivityData {
  id: string;
  memberId: string;
  member: Member;
  reportMonth: string;
  reportType: string;
  attendanceRate: number;
  attendanceCount: number;
  totalMeetings: number;
  referralsGiven: number;
  referralsReceived: number;
  oneToOnes: number;
  weeksInPeriod: number;
  ceus: number;
  visitorsInvited: number;
  tyfcbValue: number;
  tyfcbCurrency: string;
  sponsorships: number;
  source: string;
  importedAt: string;
}

interface ActivityDataResponse {
  data: ActivityData[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

interface ScoreResult {
  totalScore: number;
  colorStatus: string;
  attendanceScore: number;
  oneToOneScore: number;
  ceuScore: number;
  referralScore: number;
  tyfcbScore: number;
  visitorScore: number;
  sponsorScore: number;
}

interface CreateActivityDataResponse {
  data: {
    activityData: ActivityData;
    score: ScoreResult | null;
  };
}

interface ActivityDataQueryParams {
  memberId?: string;
  startMonth?: string;
  endMonth?: string;
  page?: number;
  limit?: number;
}

async function fetchActivityData(
  chapterId: string,
  params: ActivityDataQueryParams = {}
): Promise<ActivityDataResponse> {
  const searchParams = new URLSearchParams();
  if (params.memberId) searchParams.set("memberId", params.memberId);
  if (params.startMonth) searchParams.set("startMonth", params.startMonth);
  if (params.endMonth) searchParams.set("endMonth", params.endMonth);
  if (params.page) searchParams.set("page", params.page.toString());
  if (params.limit) searchParams.set("limit", params.limit.toString());

  const response = await fetch(
    `/api/chapters/${chapterId}/activity-data?${searchParams.toString()}`
  );
  if (!response.ok) {
    throw new Error("Failed to fetch activity data");
  }
  return response.json();
}

async function createActivityData(
  chapterId: string,
  data: CreateActivityDataInput
): Promise<CreateActivityDataResponse> {
  const response = await fetch(`/api/chapters/${chapterId}/activity-data`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
  });
  if (!response.ok) {
    const error = await response.json();
    throw new Error(error.error || "Failed to save activity data");
  }
  return response.json();
}

async function fetchMemberActivityData(
  chapterId: string,
  memberId: string,
  reportMonth: string
): Promise<ActivityData | null> {
  const response = await fetch(
    `/api/chapters/${chapterId}/activity-data?memberId=${memberId}&startMonth=${reportMonth}&endMonth=${reportMonth}`
  );
  if (!response.ok) {
    throw new Error("Failed to fetch activity data");
  }
  const result: ActivityDataResponse = await response.json();
  return result.data.length > 0 ? result.data[0] : null;
}

export function useActivityData(
  chapterId: string | null,
  params: ActivityDataQueryParams = {}
) {
  return useQuery({
    queryKey: ["activityData", chapterId, params],
    queryFn: () => fetchActivityData(chapterId!, params),
    enabled: !!chapterId,
  });
}

export function useMemberActivityData(
  chapterId: string | null,
  memberId: string | null,
  reportMonth: string | null
) {
  return useQuery({
    queryKey: ["memberActivityData", chapterId, memberId, reportMonth],
    queryFn: () => fetchMemberActivityData(chapterId!, memberId!, reportMonth!),
    enabled: !!chapterId && !!memberId && !!reportMonth,
  });
}

export function useCreateActivityData(chapterId: string | null) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (data: CreateActivityDataInput) =>
      createActivityData(chapterId!, data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["activityData", chapterId] });
      queryClient.invalidateQueries({ queryKey: ["memberActivityData"] });
      queryClient.invalidateQueries({ queryKey: ["monthlyScores"] });
    },
  });
}

export type { ActivityData, ScoreResult, ActivityDataQueryParams };
