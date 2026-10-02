"use client";

import { useQuery } from "@tanstack/react-query";

type ChapterStatus = "ACTIVE" | "INACTIVE";
type UserStatus = "ACTIVE" | "INACTIVE" | "PENDING";
type UserRole = "SUPER_ADMIN" | "CHAPTER_ADMIN" | "LT_MEMBER";

interface AdminAnalyticsFilters {
  chapterStatus?: ChapterStatus;
  userStatus?: UserStatus;
  userRole?: UserRole;
}

interface AdminAnalytics {
  filters: {
    chapterStatus: ChapterStatus | null;
    userStatus: UserStatus | null;
    userRole: UserRole | null;
  };
  chapters: {
    total: number;
    active: number;
    inactive: number;
    members: number;
  };
  users: {
    total: number;
    active: number;
    inactive: number;
    pending: number;
    superAdmins: number;
    chapterAdmins: number;
  };
}

async function fetchAdminAnalytics(filters: AdminAnalyticsFilters = {}): Promise<AdminAnalytics> {
  const searchParams = new URLSearchParams();

  if (filters.chapterStatus) searchParams.set("chapterStatus", filters.chapterStatus);
  if (filters.userStatus) searchParams.set("userStatus", filters.userStatus);
  if (filters.userRole) searchParams.set("userRole", filters.userRole);

  const query = searchParams.toString();
  const response = await fetch(`/api/admin/analytics${query ? `?${query}` : ""}`);
  const body = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new Error(body.error || "Unable to load platform analytics");
  }

  return body.data;
}

export function useAdminAnalytics(filters: AdminAnalyticsFilters = {}) {
  return useQuery({
    queryKey: ["admin-analytics", filters],
    queryFn: () => fetchAdminAnalytics(filters),
  });
}

export type { AdminAnalytics, AdminAnalyticsFilters, ChapterStatus, UserRole, UserStatus };
