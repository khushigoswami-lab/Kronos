"use client";

import { useState } from "react";
import Link from "next/link";
import { useChapterContext } from "@/contexts/ChapterContext";
import { useProfileSubmissions } from "@/hooks/useProfileSubmissions";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Loader2,
  AlertCircle,
  FileText,
  Clock,
  CheckCircle,
  XCircle,
} from "lucide-react";

const STATUS_FILTERS = [
  { label: "All", value: undefined },
  { label: "Pending", value: "PENDING" },
  { label: "Approved", value: "APPROVED" },
  { label: "Rejected", value: "REJECTED" },
] as const;

export default function ProfileReviewsPage() {
  const { selectedChapterId: chapterId } = useChapterContext();
  const [statusFilter, setStatusFilter] = useState<string | undefined>(undefined);
  const { data, isLoading, error } = useProfileSubmissions(chapterId ?? null, statusFilter);

  if (!chapterId) {
    return (
      <div className="flex flex-col items-center justify-center py-12">
        <AlertCircle className="h-12 w-12 text-yellow-500 mb-4" aria-hidden="true" />
        <h2 className="text-xl font-semibold mb-2">No Chapter Selected</h2>
        <p className="text-gray-500">Please select a chapter to view profile reviews.</p>
      </div>
    );
  }

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 dark:text-white">Profile Reviews</h1>
          <p className="text-gray-500 dark:text-gray-400 mt-1">
            Review and approve member profile submissions
          </p>
        </div>
        {data?.pendingCount !== undefined && data.pendingCount > 0 && (
          <Badge className="bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-300">
            {data.pendingCount} pending
          </Badge>
        )}
      </div>

      {/* Status filter buttons */}
      <div className="flex gap-2 mb-6">
        {STATUS_FILTERS.map((filter) => (
          <Button
            key={filter.label}
            variant={statusFilter === filter.value ? "default" : "outline"}
            size="sm"
            onClick={() => setStatusFilter(filter.value)}
            className="transition-colors duration-150"
          >
            {filter.label}
          </Button>
        ))}
      </div>

      {isLoading && (
        <div className="flex items-center justify-center py-12">
          <Loader2 className="h-8 w-8 animate-spin text-gray-400" aria-hidden="true" />
        </div>
      )}

      {error && (
        <div className="text-center py-12">
          <p className="text-red-500">Failed to load submissions</p>
        </div>
      )}

      {!isLoading && !error && data?.data.length === 0 && (
        <div className="flex flex-col items-center justify-center py-12 text-gray-400 dark:text-gray-500">
          <FileText className="h-12 w-12 mb-4" aria-hidden="true" />
          <p className="text-lg font-medium">No submissions found</p>
          <p className="text-sm mt-1">
            {statusFilter ? `No ${statusFilter.toLowerCase()} submissions` : "No profile submissions yet"}
          </p>
        </div>
      )}

      {!isLoading && !error && data && data.data.length > 0 && (
        <div className="space-y-3">
          {data.data.map((submission) => (
            <Link key={submission.id} href={`/profile-reviews/${submission.id}`}>
              <div className="border rounded-lg p-4 hover:bg-gray-50 dark:hover:bg-gray-800/50 transition-colors duration-150 cursor-pointer">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    {submission.status === "PENDING" && (
                      <Clock className="h-5 w-5 text-amber-500" aria-hidden="true" />
                    )}
                    {submission.status === "APPROVED" && (
                      <CheckCircle className="h-5 w-5 text-emerald-500" aria-hidden="true" />
                    )}
                    {submission.status === "REJECTED" && (
                      <XCircle className="h-5 w-5 text-red-500" aria-hidden="true" />
                    )}
                    <div>
                      <p className="font-medium text-gray-900 dark:text-white">
                        {submission.member.firstName} {submission.member.lastName}
                      </p>
                      <p className="text-sm text-gray-500 dark:text-gray-400">
                        {submission.member.company}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="text-sm text-gray-400 dark:text-gray-500">
                      {new Date(submission.createdAt).toLocaleDateString()}
                    </span>
                    <Badge
                      variant={
                        submission.status === "PENDING"
                          ? "secondary"
                          : submission.status === "APPROVED"
                            ? "default"
                            : "destructive"
                      }
                    >
                      {submission.status}
                    </Badge>
                  </div>
                </div>
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
