"use client";

import { useState } from "react";
import Link from "next/link";
import { useChapterContext } from "@/contexts/ChapterContext";
import { useProfileSubmissions } from "@/hooks/useProfileSubmissions";
import { VpFormMonitoringDashboard } from "@/components/vp/VpFormMonitoringDashboard";
import { DropOffTracking } from "@/components/vp/DropOffTracking";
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
        <AlertCircle className="h-12 w-12 text-status-warning-text mb-4" aria-hidden="true" />
        <h2 className="text-xl font-semibold mb-2">No Chapter Selected</h2>
        <p className="text-muted-foreground">Please select a chapter to view profile reviews.</p>
      </div>
    );
  }

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-bold text-foreground">Profile Reviews</h1>
          <p className="text-muted-foreground mt-1">
            Review and approve member profile submissions
          </p>
        </div>
        {data?.pendingCount !== undefined && data.pendingCount > 0 && (
          <Badge className="bg-status-warning text-status-warning-text">
            {data.pendingCount} pending
          </Badge>
        )}
      </div>

      <div className="mb-8 space-y-8">
        <section>
          <h2 className="text-lg font-semibold text-foreground mb-3">Form monitoring</h2>
          <VpFormMonitoringDashboard chapterId={chapterId} />
        </section>
        <section>
          <h2 className="text-lg font-semibold text-foreground mb-1">Membership drop-off</h2>
          <p className="text-sm text-muted-foreground mb-3">
            Joins versus members who left the chapter (INACTIVE). This is a membership
            funnel, not form-abandon tracking.
          </p>
          <DropOffTracking chapterId={chapterId} />
        </section>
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
          <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" aria-hidden="true" />
        </div>
      )}

      {error && (
        <div className="text-center py-12">
          <p className="text-destructive">Failed to load submissions</p>
        </div>
      )}

      {!isLoading && !error && data?.data.length === 0 && (
        <div className="flex flex-col items-center justify-center py-12 text-muted-foreground">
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
              <div className="border rounded-lg p-4 hover:bg-accent transition-colors duration-150 cursor-pointer">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    {submission.status === "PENDING" && (
                      <Clock className="h-5 w-5 text-status-warning-text" aria-hidden="true" />
                    )}
                    {submission.status === "APPROVED" && (
                      <CheckCircle className="h-5 w-5 text-status-success-text" aria-hidden="true" />
                    )}
                    {submission.status === "REJECTED" && (
                      <XCircle className="h-5 w-5 text-destructive" aria-hidden="true" />
                    )}
                    <div>
                      <p className="font-medium text-foreground">
                        {submission.member.firstName} {submission.member.lastName}
                      </p>
                      <p className="text-sm text-muted-foreground">
                        {submission.member.company}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="text-sm text-muted-foreground">
                      {new Date(submission.submittedAt).toLocaleDateString()}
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
