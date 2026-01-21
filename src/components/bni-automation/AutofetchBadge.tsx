"use client";

import { useEffect, useState, useCallback } from "react";
import { Badge } from "@/components/ui/badge";
import { Loader2, CheckCircle, XCircle, Clock, Minus, CloudDownload } from "lucide-react";
import { formatDistanceToNow } from "date-fns";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";

type ReportType = "PALMS" | "SPONSOR" | "SLIPS_AUDIT";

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
}

interface AutofetchBadgeProps {
  chapterId: string | undefined;
}

const REPORT_TYPE_LABELS: Record<ReportType, string> = {
  PALMS: "PALMS",
  SPONSOR: "Sponsor",
  SLIPS_AUDIT: "Slips Audit",
};

export function AutofetchBadge({ chapterId }: AutofetchBadgeProps) {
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
    // Auto-refresh every 30 seconds
    const interval = setInterval(fetchStatus, 30000);
    return () => clearInterval(interval);
  }, [fetchStatus]);

  if (!chapterId) {
    return null;
  }

  if (isLoading || error) {
    return null; // Silently hide if loading or error
  }

  // Calculate most recent fetch across all report types
  const getMostRecentFetch = () => {
    const fetches = Object.values(status?.lastFetchByType || {}).filter(Boolean);
    if (fetches.length === 0) return null;

    return fetches.reduce((latest, current) => {
      if (!latest) return current;
      return new Date(current!.completedAt) > new Date(latest.completedAt)
        ? current
        : latest;
    }, fetches[0]);
  };

  const mostRecentFetch = getMostRecentFetch();

  // Determine badge color with PRIORITY: Credentials > Active Job > Fetch Status
  const getBadgeStyle = () => {
    // PRIORITY 1: Credential issues (most critical)
    if (status?.credential) {
      if (status.credential.validationError) {
        // Invalid credentials - RED (highest priority)
        return {
          className: "bg-red-50 border-red-200 text-red-700 dark:bg-red-950 dark:border-red-800 dark:text-red-300",
          icon: <XCircle className="h-3 w-3" />,
          text: "Invalid creds",
        };
      }
      if (!status.credential.isValidated) {
        // Pending validation - YELLOW
        return {
          className: "bg-yellow-50 border-yellow-200 text-yellow-700 dark:bg-yellow-950 dark:border-yellow-800 dark:text-yellow-300",
          icon: <Clock className="h-3 w-3" />,
          text: "Pending",
        };
      }
    } else {
      // No credentials at all - GRAY
      return {
        className: "bg-gray-100 border-gray-200 text-gray-600 dark:bg-gray-800 dark:border-gray-700 dark:text-gray-400",
        icon: <Minus className="h-3 w-3" />,
        text: "No creds",
      };
    }

    // PRIORITY 2: Active job (credentials are valid if we got here)
    if (status?.activeJob) {
      return {
        className: "bg-blue-50 border-blue-200 text-blue-700 dark:bg-blue-950 dark:border-blue-800 dark:text-blue-300",
        icon: <Loader2 className="h-3 w-3 animate-spin" />,
        text: "Fetching",
      };
    }

    // PRIORITY 3: Fetch status (only if credentials are valid)
    if (!mostRecentFetch) {
      // Never fetched - gray
      return {
        className: "bg-gray-100 border-gray-200 text-gray-600 dark:bg-gray-800 dark:border-gray-700 dark:text-gray-400",
        icon: <Minus className="h-3 w-3" />,
        text: "Never",
      };
    }

    if (!mostRecentFetch.success) {
      // Failed - red
      return {
        className: "bg-red-50 border-red-200 text-red-700 dark:bg-red-950 dark:border-red-800 dark:text-red-300",
        icon: <XCircle className="h-3 w-3" />,
        text: formatDistanceToNow(new Date(mostRecentFetch.completedAt), { addSuffix: true }),
      };
    }

    // Check age
    const hoursSince = (Date.now() - new Date(mostRecentFetch.completedAt).getTime()) / (1000 * 60 * 60);

    if (hoursSince < 24) {
      // Recent success - green
      return {
        className: "bg-green-50 border-green-200 text-green-700 dark:bg-green-950 dark:border-green-800 dark:text-green-300",
        icon: <CheckCircle className="h-3 w-3" />,
        text: formatDistanceToNow(new Date(mostRecentFetch.completedAt), { addSuffix: true }),
      };
    }

    // Old success - yellow/amber
    return {
      className: "bg-yellow-50 border-yellow-200 text-yellow-700 dark:bg-yellow-950 dark:border-yellow-800 dark:text-yellow-300",
      icon: <Clock className="h-3 w-3" />,
      text: formatDistanceToNow(new Date(mostRecentFetch.completedAt), { addSuffix: true }),
    };
  };

  const badgeStyle = getBadgeStyle();

  // Tooltip content showing detailed status
  const tooltipContent = (
    <div className="space-y-2">
      <div className="font-semibold text-xs border-b pb-1">BNI Auto-Fetch Status</div>

      {/* Active job */}
      {status?.activeJob && (
        <div className="text-xs">
          <div className="font-medium text-blue-400">Currently Fetching:</div>
          <div className="text-muted-foreground">
            {status.activeJob.reportTypes.map((t) => REPORT_TYPE_LABELS[t]).join(", ")}
          </div>
        </div>
      )}

      {/* Last fetch by type */}
      <div className="text-xs space-y-1">
        <div className="font-medium">Last Fetch:</div>
        {(["PALMS", "SPONSOR", "SLIPS_AUDIT"] as ReportType[]).map((type) => {
          const lastFetch = status?.lastFetchByType[type];
          return (
            <div key={type} className="flex items-center justify-between gap-3">
              <span>{REPORT_TYPE_LABELS[type]}</span>
              {lastFetch ? (
                <div className="flex items-center gap-1 text-muted-foreground">
                  {lastFetch.success ? (
                    <CheckCircle className="h-3 w-3 text-green-500" />
                  ) : (
                    <XCircle className="h-3 w-3 text-red-500" />
                  )}
                  <span>{formatDistanceToNow(new Date(lastFetch.completedAt), { addSuffix: true })}</span>
                </div>
              ) : (
                <span className="text-muted-foreground">Never</span>
              )}
            </div>
          );
        })}
      </div>

      {/* Schedule */}
      {status?.schedule && (
        <div className="text-xs pt-1 border-t">
          <div className="flex items-center justify-between">
            <span className="font-medium">Schedule:</span>
            <span className={status.schedule.isEnabled ? "text-green-500" : "text-gray-500"}>
              {status.schedule.isEnabled ? "Enabled" : "Disabled"}
            </span>
          </div>
          {status.schedule.isEnabled && status.schedule.nextScheduledAt && (
            <div className="text-muted-foreground">
              Next: {formatDistanceToNow(new Date(status.schedule.nextScheduledAt), { addSuffix: true })}
            </div>
          )}
        </div>
      )}

      {/* Credentials */}
      {status?.credential && (
        <div className="text-xs pt-1 border-t">
          <div className="flex items-center justify-between">
            <span className="font-medium">Credentials:</span>
            <span className={status.credential.isValidated ? "text-green-500" : status.credential.validationError ? "text-red-500" : "text-yellow-500"}>
              {status.credential.isValidated ? "Validated" : status.credential.validationError ? "Invalid" : "Pending"}
            </span>
          </div>
          {status.credential.lastValidatedAt && (
            <div className="text-muted-foreground">
              Validated: {formatDistanceToNow(new Date(status.credential.lastValidatedAt), { addSuffix: true })}
            </div>
          )}
          {status.credential.validationError && (
            <div className="text-red-400 text-xs mt-1">
              Error: {status.credential.validationError}
            </div>
          )}
        </div>
      )}
    </div>
  );

  return (
    <TooltipProvider delayDuration={300}>
      <Tooltip>
        <TooltipTrigger asChild>
          <Badge
            variant="outline"
            className={`${badgeStyle.className} flex items-center gap-1.5 cursor-help px-2 py-1 text-xs border`}
          >
            <CloudDownload className="h-3 w-3 hidden sm:block" />
            <span className="hidden md:inline">Last fetch:</span>
            <span className="hidden sm:inline md:hidden">Fetch:</span>
            <span className="font-medium">{badgeStyle.text}</span>
            {badgeStyle.icon}
          </Badge>
        </TooltipTrigger>
        <TooltipContent side="bottom" className="max-w-xs">
          {tooltipContent}
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}
