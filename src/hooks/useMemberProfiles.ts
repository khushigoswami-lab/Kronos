"use client";

import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { ReviewSubmissionInput } from "@/lib/validations/profile";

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

interface ProfileSubmission {
  id: string;
  memberProfileId: string;
  submittedData: Record<string, unknown>;
  status: "PENDING" | "APPROVED" | "REJECTED";
  reviewedBy: string | null;
  reviewedAt: string | null;
  reviewNote: string | null;
  submittedAt: string;
  memberProfile: {
    id: string;
    displayFirstName: string | null;
    displayLastName: string | null;
    companyName: string | null;
    member: {
      id: string;
      firstName: string;
      lastName: string;
      email: string;
      company: string;
    };
  } & Record<string, unknown>;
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

// Fetch submissions for a chapter
async function fetchSubmissions(
  chapterId: string,
  status: string = "PENDING"
): Promise<{ data: ProfileSubmission[] }> {
  const res = await fetch(`/api/chapters/${chapterId}/profiles/submissions?status=${status}`);
  if (!res.ok) throw new Error("Failed to fetch submissions");
  return res.json();
}

// Fetch single submission
async function fetchSubmission(
  chapterId: string,
  id: string
): Promise<{ data: ProfileSubmission }> {
  const res = await fetch(`/api/chapters/${chapterId}/profiles/submissions/${id}`);
  if (!res.ok) throw new Error("Failed to fetch submission");
  return res.json();
}

// Review a submission (approve/reject)
async function reviewSubmission({
  chapterId,
  id,
  data,
}: {
  chapterId: string;
  id: string;
  data: ReviewSubmissionInput;
}): Promise<{ message: string }> {
  const res = await fetch(`/api/chapters/${chapterId}/profiles/submissions/${id}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
  });
  if (!res.ok) {
    const err = await res.json();
    throw new Error(err.error || "Failed to review submission");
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

export function useProfileSubmissions(chapterId: string | null, status: string = "PENDING") {
  return useQuery({
    queryKey: ["profile-submissions", chapterId, status],
    queryFn: () => fetchSubmissions(chapterId!, status),
    enabled: !!chapterId,
  });
}

export function useProfileSubmission(chapterId: string | null, id: string | null) {
  return useQuery({
    queryKey: ["profile-submission", chapterId, id],
    queryFn: () => fetchSubmission(chapterId!, id!),
    enabled: !!chapterId && !!id,
  });
}

export function useReviewSubmission() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: reviewSubmission,
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({ queryKey: ["profile-submissions", variables.chapterId] });
      queryClient.invalidateQueries({ queryKey: ["profile-submission", variables.chapterId, variables.id] });
      queryClient.invalidateQueries({ queryKey: ["profiles", variables.chapterId] });
    },
  });
}

export type { MemberProfile, ProfileSubmission };
