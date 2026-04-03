"use client";

import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useChapters } from "@/hooks/useChapters";
import { useUsers } from "@/hooks/useUsers";
import {
  ArrowLeft,
  Building2,
  Users,
  TrendingUp,
  Activity,
  Loader2,
} from "lucide-react";

export default function AdminAnalyticsPage() {
  const { data: chaptersData, isLoading: chaptersLoading } = useChapters({
    limit: 100,
  });
  const { data: usersData, isLoading: usersLoading } = useUsers({
    limit: 100,
  });

  const isLoading = chaptersLoading || usersLoading;

  // Calculate stats
  const chapters = chaptersData?.data || [];
  const users = usersData?.data || [];

  const activeChapters = chapters.filter((c) => c.status === "ACTIVE").length;
  const inactiveChapters = chapters.filter((c) => c.status === "INACTIVE").length;
  const totalMembers = chapters.reduce((sum, c) => sum + (c._count?.members || 0), 0);

  const activeUsers = users.filter((u) => u.status === "ACTIVE").length;
  const superAdmins = users.filter((u) => u.role === "SUPER_ADMIN").length;
  const chapterAdmins = users.filter((u) => u.role === "CHAPTER_ADMIN").length;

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
          <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
        </div>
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
                    <p className="text-2xl font-bold">{chapters.length}</p>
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
                    <p className="text-2xl font-bold">{totalMembers}</p>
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
                    <p className="text-2xl font-bold">{users.length}</p>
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
                    <p className="text-2xl font-bold">{activeChapters}</p>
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
                    <span className="font-semibold text-status-success-text">{activeChapters}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-muted-foreground">Inactive Chapters</span>
                    <span className="font-semibold text-muted-foreground">{inactiveChapters}</span>
                  </div>
                  <div className="flex items-center justify-between border-t pt-4">
                    <span className="text-muted-foreground">Average Members per Chapter</span>
                    <span className="font-semibold">
                      {activeChapters > 0
                        ? Math.round(totalMembers / activeChapters)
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
                    <span className="font-semibold text-status-info-text">{superAdmins}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-muted-foreground">Chapter Admins</span>
                    <span className="font-semibold text-status-info-text">{chapterAdmins}</span>
                  </div>
                  <div className="flex items-center justify-between border-t pt-4">
                    <span className="text-muted-foreground">Active Users</span>
                    <span className="font-semibold text-status-success-text">{activeUsers}</span>
                  </div>
                </div>
              </CardContent>
            </Card>
          </div>

          {/* Chapters List */}
          <Card>
            <CardHeader>
              <CardTitle>Chapters Overview</CardTitle>
              <CardDescription>All chapters in the system</CardDescription>
            </CardHeader>
            <CardContent>
              {chapters.length === 0 ? (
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
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
