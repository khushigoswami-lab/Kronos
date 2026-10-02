"use client";

import Link from "next/link";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useAdminAnalytics } from "@/hooks/useAdminAnalytics";
import { useChapters } from "@/hooks/useChapters";
import {
  ArrowLeft,
  Building2,
  Users,
  TrendingUp,
  Activity,
  Loader2,
} from "lucide-react";

export default function AdminAnalyticsPage() {
  const { data, isLoading, isError, error, refetch } = useAdminAnalytics();
  const [chapterPage, setChapterPage] = useState(1);
  const {
    data: chaptersData,
    isLoading: chaptersLoading,
    isError: chaptersError,
    error: chaptersErrorDetail,
    refetch: refetchChapters,
  } = useChapters({ page: chapterPage, limit: 20 });
  const chapters = chaptersData?.data ?? [];
  const pagination = chaptersData?.pagination ?? {
    page: chapterPage,
    limit: 20,
    total: 0,
    totalPages: 0,
  };
  const firstChapter = pagination.total === 0 ? 0 : (pagination.page - 1) * pagination.limit + 1;
  const lastChapter = Math.min(pagination.page * pagination.limit, pagination.total);

  return (
    <div>
      <div className="flex items-center gap-4 mb-6">
        <Link href="/admin">
          <Button variant="ghost" size="sm">
            <ArrowLeft className="h-4 w-4 mr-2" />
            Back
          </Button>
        </Link>
        <div>
          <h1 className="text-2xl font-bold text-foreground">Platform Analytics</h1>
          <p className="text-muted-foreground">Overview of the BNI TLR Tracker platform</p>
        </div>
      </div>

      {isLoading ? (
        <div className="flex items-center justify-center py-12">
          <Loader2
            className="h-8 w-8 animate-spin text-muted-foreground"
            role="status"
            aria-label="Loading analytics"
          />
        </div>
      ) : isError || !data ? (
        <Card role="alert">
          <CardHeader>
            <CardTitle>Analytics unavailable</CardTitle>
            <CardDescription>
              {error instanceof Error ? error.message : "Unable to load platform analytics."}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Button onClick={() => refetch()}>Retry</Button>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-4">
          {/* Overview Cards */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
            <Card>
              <CardContent className="p-4">
                <div className="flex items-center gap-4">
                  <div className="p-3 bg-status-info rounded-lg">
                    <Building2 className="h-6 w-6 text-status-info-text" aria-hidden="true" />
                  </div>
                  <div>
                    <p className="text-2xl font-bold">{data.chapters.total}</p>
                    <p className="text-sm text-muted-foreground">Total Chapters</p>
                  </div>
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardContent className="p-4">
                <div className="flex items-center gap-4">
                  <div className="p-3 bg-status-success rounded-lg">
                    <Users className="h-6 w-6 text-status-success-text" aria-hidden="true" />
                  </div>
                  <div>
                    <p className="text-2xl font-bold">{data.chapters.members}</p>
                    <p className="text-sm text-muted-foreground">Total Members</p>
                  </div>
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardContent className="p-4">
                <div className="flex items-center gap-4">
                  <div className="p-3 bg-status-info rounded-lg">
                    <TrendingUp className="h-6 w-6 text-status-info-text" aria-hidden="true" />
                  </div>
                  <div>
                    <p className="text-2xl font-bold">{data.users.total}</p>
                    <p className="text-sm text-muted-foreground">Admin Users</p>
                  </div>
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardContent className="p-4">
                <div className="flex items-center gap-4">
                  <div className="p-3 bg-status-warning rounded-lg">
                    <Activity className="h-6 w-6 text-status-warning-text" aria-hidden="true" />
                  </div>
                  <div>
                    <p className="text-2xl font-bold">{data.chapters.active}</p>
                    <p className="text-sm text-muted-foreground">Active Chapters</p>
                  </div>
                </div>
              </CardContent>
            </Card>
          </div>

          {/* Detailed Stats */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* Chapter Stats */}
            <Card>
              <CardHeader>
                <CardTitle>Chapter Statistics</CardTitle>
                <CardDescription>Breakdown by status</CardDescription>
              </CardHeader>
              <CardContent>
                <div className="space-y-4">
                  <div className="flex items-center justify-between">
                    <span className="text-muted-foreground">Active Chapters</span>
                    <span className="font-semibold text-status-success-text">{data.chapters.active}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-muted-foreground">Inactive Chapters</span>
                    <span className="font-semibold text-muted-foreground">{data.chapters.inactive}</span>
                  </div>
                  <div className="flex items-center justify-between border-t pt-4">
                    <span className="text-muted-foreground">Average Members per Chapter</span>
                    <span className="font-semibold">
                      {data.chapters.active > 0
                        ? Math.round(data.chapters.members / data.chapters.active)
                        : 0}
                    </span>
                  </div>
                </div>
              </CardContent>
            </Card>

            {/* User Stats */}
            <Card>
              <CardHeader>
                <CardTitle>User Statistics</CardTitle>
                <CardDescription>Breakdown by role</CardDescription>
              </CardHeader>
              <CardContent>
                <div className="space-y-4">
                  <div className="flex items-center justify-between">
                    <span className="text-muted-foreground">Super Admins</span>
                    <span className="font-semibold text-status-info-text">{data.users.superAdmins}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-muted-foreground">Chapter Admins</span>
                    <span className="font-semibold text-status-info-text">{data.users.chapterAdmins}</span>
                  </div>
                  <div className="flex items-center justify-between border-t pt-4">
                    <span className="text-muted-foreground">Active Users</span>
                    <span className="font-semibold text-status-success-text">{data.users.active}</span>
                  </div>
                </div>
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader>
              <CardTitle>Chapters Overview</CardTitle>
              <CardDescription>
                Page {pagination.page} of {Math.max(pagination.totalPages, 1)} · {pagination.total} chapters
              </CardDescription>
            </CardHeader>
            <CardContent>
              {chaptersLoading ? (
                <div className="flex items-center justify-center py-8">
                  <Loader2
                    className="h-6 w-6 animate-spin text-muted-foreground"
                    role="status"
                    aria-label="Loading chapter overview"
                  />
                </div>
              ) : chaptersError ? (
                <div className="space-y-3" role="alert">
                  <p className="text-sm text-muted-foreground">
                    {chaptersErrorDetail instanceof Error
                      ? chaptersErrorDetail.message
                      : "Unable to load chapter overview."}
                  </p>
                  <Button variant="outline" size="sm" onClick={() => refetchChapters()}>
                    Retry chapter overview
                  </Button>
                </div>
              ) : chapters.length === 0 ? (
                <p className="text-muted-foreground text-center py-4">No chapters found</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full">
                    <thead>
                      <tr className="border-b text-left">
                        <th className="pb-3 font-medium">Chapter</th>
                        <th className="pb-3 font-medium">Status</th>
                        <th className="pb-3 font-medium text-right">Members</th>
                        <th className="pb-3 font-medium text-right">Admins</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y">
                      {chapters.map((chapter) => (
                        <tr key={chapter.id}>
                          <td className="py-3">
                            <Link
                              href={`/admin/chapters/${chapter.id}`}
                              className="hover:text-status-info-text"
                            >
                              {chapter.name}
                            </Link>
                          </td>
                          <td className="py-3">
                            <span
                              className={`inline-flex items-center px-2 py-1 rounded-full text-xs font-medium ${
                                chapter.status === "ACTIVE"
                                  ? "bg-status-success text-status-success-text"
                                  : "bg-muted text-muted-foreground"
                              }`}
                            >
                              {chapter.status}
                            </span>
                          </td>
                          <td className="py-3 text-right">{chapter._count?.members || 0}</td>
                          <td className="py-3 text-right">{chapter._count?.users || 0}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {!chaptersLoading && !chaptersError && pagination.total > 0 ? (
                <div className="flex items-center justify-between gap-3 border-t mt-4 pt-4">
                  <p className="text-sm text-muted-foreground">
                    Showing {firstChapter}–{lastChapter} of {pagination.total} chapters
                  </p>
                  <div className="flex gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setChapterPage((page) => Math.max(1, page - 1))}
                      disabled={pagination.page <= 1}
                    >
                      Previous
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setChapterPage((page) => Math.min(pagination.totalPages, page + 1))}
                      disabled={pagination.page >= pagination.totalPages}
                    >
                      Next
                    </Button>
                  </div>
                </div>
              ) : null}
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
