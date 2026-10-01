"use client";

import { useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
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
  Copy,
  Check,
  ExternalLink,
} from "lucide-react";

const STATUS_FILTERS = [
  { label: "All", value: undefined },
  { label: "Pending", value: "PENDING" },
  { label: "Approved", value: "APPROVED" },
  { label: "Rejected", value: "REJECTED" },
] as const;

function formatSubmissionDate(submission: { submittedAt?: string | null; createdAt?: string | null }): string {
  const raw = submission.submittedAt || submission.createdAt;
  if (!raw) return "";
  const d = new Date(raw);
  return isNaN(d.getTime()) ? "" : d.toLocaleDateString();
}

export default function ProfileReviewsPage() {
  const params = useParams();
  const { selectedChapterId: chapterId, selectedChapter } = useChapterContext();
  const chapterSlug =
    (params?.chapterSlug as string) ||
    selectedChapter?.slug ||
    "kronos";
  const [statusFilter, setStatusFilter] = useState<string | undefined>(undefined);
  const [copied, setCopied] = useState(false);
  const { data, isLoading, error } = useProfileSubmissions(chapterId ?? null, statusFilter);

  const publicSlug =
    (selectedChapter as any)?.isReferenceChapter || selectedChapter?.slug === "test-kronos"
      ? "kronos1"
      : (selectedChapter?.slug ?? "kronos1");
  const publicPath = `/profile/${publicSlug}`;

  const copyPublicLink = () => {
    const origin = typeof window !== "undefined" ? window.location.origin : "";
    navigator.clipboard.writeText(`${origin}${publicPath}`);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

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
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-6">
        <div>
          <h1 className="text-2xl font-bold text-foreground">Profile Reviews</h1>
          <p className="text-muted-foreground mt-1">
            Review and approve member profile submissions
          </p>
        </div>
        <div className="flex items-center gap-2">
          {data?.pendingCount !== undefined && data.pendingCount > 0 && (
            <Badge className="bg-status-warning text-status-warning-text">
              {data.pendingCount} pending
            </Badge>
          )}
          <Button
            variant="outline"
            size="sm"
            onClick={copyPublicLink}
            className="flex items-center gap-1.5"
          >
            {copied ? (
              <>
                <Check className="h-4 w-4 text-status-success-text" />
                <span>Link Copied</span>
              </>
            ) : (
              <>
                <Copy className="h-4 w-4" />
                <span>Copy Public Form Link</span>
              </>
            )}
          </Button>
          <a
            href={publicPath}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex"
          >
            <Button variant="ghost" size="sm" className="flex items-center gap-1">
              <ExternalLink className="h-4 w-4" />
              <span className="sr-only sm:not-sr-only">Open</span>
            </Button>
          </a>
        </div>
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
            <Link key={submission.id} href={`/${chapterSlug}/profile-reviews/${submission.id}`}>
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
                      {formatSubmissionDate(submission)}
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
