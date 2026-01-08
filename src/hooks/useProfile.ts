"use client";

import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";

interface UserProfile {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  role: "SUPER_ADMIN" | "CHAPTER_ADMIN";
  status: "ACTIVE" | "INACTIVE" | "PENDING";
  lastLoginAt: string | null;
  createdAt: string;
  chapter: {
    id: string;
    name: string;
    slug: string;
    timezone?: string;
    currency?: string;
    membershipFee?: string;
  } | null;
}

interface UpdateProfileInput {
  firstName?: string;
  lastName?: string;
  currentPassword?: string;
  newPassword?: string;
}

async function fetchProfile(): Promise<{ data: UserProfile }> {
  const response = await fetch("/api/profile");
  if (!response.ok) {
    const error = await response.json();
    throw new Error(error.error || "Failed to fetch profile");
  }
  return response.json();
}

async function updateProfile(data: UpdateProfileInput): Promise<{ data: UserProfile; message: string }> {
  const response = await fetch("/api/profile", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
  });
  if (!response.ok) {
    const error = await response.json();
    throw new Error(error.error || "Failed to update profile");
  }
  return response.json();
}

export function useProfile() {
  return useQuery({
    queryKey: ["profile"],
    queryFn: fetchProfile,
    staleTime: 5 * 60 * 1000, // 5 minutes
  });
}

export function useUpdateProfile() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: updateProfile,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["profile"] });
    },
  });
}

export type { UserProfile, UpdateProfileInput };
