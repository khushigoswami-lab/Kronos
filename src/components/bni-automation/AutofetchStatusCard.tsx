"use client";

import { useEffect, useState, useCallback } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Loader2, CheckCircle, XCircle, Clock, RefreshCw, CloudDownload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { formatDistanceToNow } from "date-fns";

type ReportType =
  | "PALMS"
  | "SPONSOR"
  | "SLIPS_AUDIT"
  | "CHAPTER_ROSTER"
  | "MEMBER_TRAINING"
  | "VISITOR";

interface FetchStatus {
  activeJob: {
    id: string;
    status: string;
    reportTypes: ReportType[];
    createdAt: string;
    startedAt: string | null;
    attempts: number;
  } | null;
  lastFetchByType: Record<
    ReportType,
    {
      success: boolean;
      completedAt: string;
      reportMonth: string;
      errorMessage: string | null;
    } | null
  >;
  schedule: {
    isEnabled: boolean;
    nextScheduledAt: string | null;
  } | null;
  credential: {
    isValidated: boolean;
    lastValidatedAt: string | null;
    validationError: string | null;
  } | null;
  automation: {
    scheduleState: "ENABLED" | "DISABLED" | "NEVER_CONFIGURED";
    credentialState: "MISSING" | "VALIDATED" | "INVALID" | "PENDING";
  };
}

interface AutofetchStatusCardProps {
  chapterId: string | undefined;
}

const REPORT_TYPE_LABELS: Record<ReportType, string> = {
  PALMS: "PALMS",
  SPONSOR: "Sponsor",
  SLIPS_AUDIT: "Slips Audit",
  CHAPTER_ROSTER: "Chapter Roster",
  MEMBER_TRAINING: "Member Training",
  VISITOR: "Visitor",
};

export function AutofetchStatusCard({ chapterId }: AutofetchStatusCardProps) {
  const [status, setStatus] = useState<FetchStatus | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchStatus = useCallback(async () => {
    if (!chapterId) {
      setIsLoading(false);
      return;
    }

    try {
      const response = await fetch(`/api/chapters/${chapterId}/bni-fetch/status`);
      if (!response.ok) {
        throw new Error("Failed to fetch status");
      }
      const data = await response.json();
      setStatus(data);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load status");
    } finally {
      setIsLoading(false);
    }
  }, [chapterId]);

  useEffect(() => {
    fetchStatus();
  }, [fetchStatus]);

  // Poll while there's an active job
  useEffect(() => {
    if (status?.activeJob) {
      const interval = setInterval(fetchStatus, 5000);
      return () => clearInterval(interval);
    }
  }, [status?.activeJob, fetchStatus]);

  if (!chapterId) {
    return null;
  }

  if (isLoading) {
    return null;
  }

  if (error) {
    return (
      <Card>
        <CardContent className="py-4">
          <div className="flex items-center justify-between">
            <span className="text-sm text-status-error-text">{error}</span>
            <Button variant="ghost" size="sm" onClick={fetchStatus}>
              <RefreshCw className="h-4 w-4" />
            </Button>
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <CloudDownload className="h-4 w-4 text-muted-foreground" />
            <CardTitle className="text-sm font-medium">BNI Auto-Fetch Status</CardTitle>
          </div>
          <Button variant="ghost" size="sm" onClick={fetchStatus}>
            <RefreshCw className="h-3 w-3" />
          </Button>
        </div>
      </CardHeader>
      <CardContent className="space-y-3">
        {/* Active Job */}
        {status?.activeJob && (
          <div className="p-2 bg-status-info rounded-md">
            <div className="flex items-center gap-2">
              <Loader2 className="h-3 w-3 animate-spin text-status-info-text" />
              <span className="text-xs font-medium">
                {status.activeJob.status === "PROCESSING" ? "Fetching" : "Pending"}:{" "}
                {status.activeJob.reportTypes.map((t) => REPORT_TYPE_LABELS[t]).join(", ")}
              </span>
            </div>
            <p className="text-xs text-muted-foreground mt-1">
              Started {formatDistanceToNow(new Date(status.activeJob.createdAt), { addSuffix: true })}
              {status.activeJob.attempts > 1 && ` (attempt ${status.activeJob.attempts})`}
            </p>
          </div>
        )}

        {/* Last Fetch by Type */}
        <div className="space-y-1.5">
          <h4 className="text-xs font-medium text-muted-foreground">Last Fetch</h4>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            {(["PALMS", "SPONSOR", "SLIPS_AUDIT"] as ReportType[]).map((type) => {
              const lastFetch = status?.lastFetchByType[type];
              return (
                <div
                  key={type}
                  className="flex items-center justify-between text-xs p-2 rounded-md bg-muted/50"
                >
                  <span className="font-medium">{REPORT_TYPE_LABELS[type]}</span>
                  {lastFetch ? (
                    <div className="flex items-center gap-1.5">
                      {lastFetch.success ? (
                        <CheckCircle className="h-3 w-3 text-status-success-text" />
                      ) : (
                        <XCircle className="h-3 w-3 text-status-error-text" />
                      )}
                      <span className="text-xs text-muted-foreground">
                        {formatDistanceToNow(new Date(lastFetch.completedAt), {
                          addSuffix: true,
                        })}
                      </span>
                    </div>
                  ) : (
                    <span className="text-xs text-muted-foreground">Never</span>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Schedule Status */}
        {status?.automation && (
          <div className="flex items-center justify-between text-xs pt-1 border-t">
            <span className="text-muted-foreground">Schedule</span>
            <Badge
              variant="outline"
              className={
                status.automation.scheduleState === "ENABLED"
                  ? "bg-status-success text-status-success-text text-xs px-2 py-0"
                  : "bg-muted text-muted-foreground text-xs px-2 py-0"
              }
            >
              {status.automation.scheduleState === "NEVER_CONFIGURED"
                ? "Not configured"
                : status.automation.scheduleState === "ENABLED"
                  ? "Enabled"
                  : "Disabled"}
            </Badge>
          </div>
        )}
        {status?.schedule && (
          <div className="flex items-center justify-between text-xs pt-1 border-t">
            <span className="text-muted-foreground">Next fetch</span>
            {status.schedule.isEnabled ? (
              <div className="flex items-center gap-2">
                <Badge variant="outline" className="bg-status-success text-status-success-text text-xs px-2 py-0">
                  Enabled
                </Badge>
                {status.schedule.nextScheduledAt && (
                  <span className="text-xs text-muted-foreground">
                    <Clock className="inline h-3 w-3 mr-1" />
                    {formatDistanceToNow(new Date(status.schedule.nextScheduledAt), {
                      addSuffix: true,
                    })}
                  </span>
                )}
              </div>
            ) : (
              <Badge variant="outline" className="bg-muted text-muted-foreground text-xs px-2 py-0">
                Disabled
              </Badge>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
