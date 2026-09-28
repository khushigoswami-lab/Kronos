"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { AlertCircle, Loader2, CheckCircle2, XCircle } from "lucide-react";
import { cn } from "@/lib/utils";

interface BniConnectBannerProps {
  chapterId: string | null;
}

type Status = "loading" | "connected" | "validating" | "not-connected" | "error";
type ReportStatus = "pending" | "success" | "error" | "waiting";
type ReportType = "PALMS" | "SPONSOR" | "SLIPS_AUDIT" | "VISITOR";

function reportStatusFromFetch(
  lastFetch: { success: boolean; errorMessage: string | null } | null | undefined,
  isThisTypeFetching: boolean
): ReportStatus {
  if (lastFetch?.success) return "success";
  // Only spin for the report types in the active job — never for siblings,
  // and never on a plain page refresh with no job.
  if (isThisTypeFetching) return "pending";
  if (lastFetch && !lastFetch.success) return "error";
  return "waiting";
}

export function BniConnectBanner({ chapterId }: BniConnectBannerProps) {
  const [status, setStatus] = useState<Status>("loading");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [fetchStatusReady, setFetchStatusReady] = useState(false);
  const [hasActiveJob, setHasActiveJob] = useState(false);
  const [reportStatuses, setReportStatuses] = useState<{
    palms: ReportStatus;
    sponsor: ReportStatus;
    slips: ReportStatus;
  }>({
    palms: "waiting",
    sponsor: "waiting",
    slips: "waiting",
  });

  useEffect(() => {
    if (!chapterId) {
      setStatus("loading");
      setFetchStatusReady(false);
      setHasActiveJob(false);
      return;
    }

    let cancelled = false;
    setStatus("loading");
    setFetchStatusReady(false);
    setHasActiveJob(false);
    setReportStatuses({ palms: "waiting", sponsor: "waiting", slips: "waiting" });

    const checkStatus = async () => {
      try {
        const credRes = await fetch(`/api/chapters/${chapterId}/bni-credentials/status`);
        if (cancelled) return;

        if (!credRes.ok) {
          // 404 (no credential row) or any other error — treat as not connected.
          setStatus("not-connected");
          return;
        }

        const credData = await credRes.json();
        if (credData.isValidated === true) {
          setStatus("connected");
        } else if (credData.error) {
          setStatus("error");
          setErrorMessage(credData.error);
        } else {
          setStatus("validating");
        }
      } catch {
        if (!cancelled) setStatus("not-connected");
      }

      try {
        const fetchRes = await fetch(`/api/chapters/${chapterId}/bni-fetch/status`);
        if (cancelled) return;
        if (!fetchRes.ok) {
          setFetchStatusReady(true);
          setHasActiveJob(false);
          return;
        }
        const fetchDetails = await fetchRes.json();
        const activeTypes = new Set<ReportType>(
          (fetchDetails.activeJob?.reportTypes as ReportType[] | undefined) ?? []
        );
        setHasActiveJob(Boolean(fetchDetails.activeJob));
        setReportStatuses({
          palms: reportStatusFromFetch(
            fetchDetails.lastFetchByType?.PALMS,
            activeTypes.has("PALMS")
          ),
          sponsor: reportStatusFromFetch(
            fetchDetails.lastFetchByType?.SPONSOR,
            activeTypes.has("SPONSOR")
          ),
          slips: reportStatusFromFetch(
            fetchDetails.lastFetchByType?.SLIPS_AUDIT,
            activeTypes.has("SLIPS_AUDIT")
          ),
        });
        setFetchStatusReady(true);
      } catch {
        if (!cancelled) {
          setFetchStatusReady(true);
          setHasActiveJob(false);
        }
      }
    };

    checkStatus();

    // Refresh every 6 seconds while in flight
    const interval = setInterval(checkStatus, 6000);

    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, [chapterId]);

  // Hide banner if:
  // 1. No chapterId or still initial loading
  // 2. Connected but fetch status not ready yet (avoids flash of PALMS spinners on refresh)
  // 3. Already connected AND all 3 initial reports have successfully fetched
  const allReportsFetched =
    reportStatuses.palms === "success" &&
    reportStatuses.sponsor === "success" &&
    reportStatuses.slips === "success";

  if (
    !chapterId ||
    status === "loading" ||
    (status === "connected" && !fetchStatusReady) ||
    (status === "connected" && allReportsFetched)
  ) {
    return null;
  }

  const isNotConnected = status === "not-connected";
  const isError = status === "error";
  const showHeaderSpinner = !isNotConnected && !isError && hasActiveJob;

  const renderReportStatus = (reportStatus: ReportStatus) => {
    if (reportStatus === "success") {
      return (
        <span className="text-emerald-600 font-semibold flex items-center justify-center gap-1">
          <CheckCircle2 className="h-3.5 w-3.5" /> Connected
        </span>
      );
    }
    if (reportStatus === "error") {
      return (
        <span className="text-destructive font-semibold flex items-center justify-center gap-1">
          <XCircle className="h-3.5 w-3.5" /> Failed
        </span>
      );
    }
    if (reportStatus === "waiting") {
      return (
        <span className="text-muted-foreground flex items-center justify-center gap-1">
          Waiting
        </span>
      );
    }
    return (
      <span className="text-muted-foreground flex items-center justify-center gap-1">
        <Loader2 className="h-3 w-3 animate-spin" /> In Progress
      </span>
    );
  };

  return (
    <div
      role="status"
      data-testid="bni-connect-banner"
      className={cn(
        "relative w-full rounded-lg border p-4 text-sm shadow-sm space-y-3",
        isError
          ? "border-destructive/30 bg-destructive/10 text-destructive"
          : "border-status-warning/20 bg-status-warning/10 text-status-warning-text"
      )}
    >
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
        <div className="flex items-start gap-2.5 sm:items-center">
          {isError ? (
            <AlertCircle className="h-4 w-4 flex-shrink-0 mt-0.5 sm:mt-0 text-destructive" aria-hidden="true" />
          ) : isNotConnected ? (
            <AlertCircle className="h-4 w-4 flex-shrink-0 mt-0.5 sm:mt-0" aria-hidden="true" />
          ) : showHeaderSpinner ? (
            <Loader2 className="h-4 w-4 flex-shrink-0 mt-0.5 sm:mt-0 animate-spin text-status-warning-text" aria-hidden="true" />
          ) : (
            <AlertCircle className="h-4 w-4 flex-shrink-0 mt-0.5 sm:mt-0" aria-hidden="true" />
          )}
          <p className="leading-snug font-medium">
            {isNotConnected
              ? "Connect your BNI account to start pulling your chapter's data"
              : isError
              ? `BNI connection error: ${errorMessage || "Validation failed"}. Please check credentials in Settings.`
              : hasActiveJob
              ? "BNI account connected — pulling your chapter's data..."
              : "BNI account connected — waiting for first report fetch"}
          </p>
        </div>
        <Link
          href="/settings"
          className={cn(
            "shrink-0 self-end rounded-md border px-3 py-1 text-xs font-semibold transition-colors sm:self-auto",
            isError
              ? "border-destructive/40 text-destructive hover:bg-destructive/20"
              : "border-status-warning-text/30 text-status-warning-text hover:bg-status-warning/20"
          )}
        >
          {isNotConnected ? "Connect Now" : isError ? "Update Credentials" : "Settings"}
        </Link>
      </div>

      {/* Progress Cards */}
      <div className="grid grid-cols-3 gap-2 pt-2 border-t border-status-warning-text/20">
        <div className="rounded-md bg-background/80 dark:bg-background/40 p-2.5 text-center text-xs border border-border">
          <span className="font-medium block mb-1 text-foreground">PALMS Report</span>
          {renderReportStatus(reportStatuses.palms)}
        </div>
        <div className="rounded-md bg-background/80 dark:bg-background/40 p-2.5 text-center text-xs border border-border">
          <span className="font-medium block mb-1 text-foreground">Sponsor Report</span>
          {renderReportStatus(reportStatuses.sponsor)}
        </div>
        <div className="rounded-md bg-background/80 dark:bg-background/40 p-2.5 text-center text-xs border border-border">
          <span className="font-medium block mb-1 text-foreground">Slips Audit</span>
          {renderReportStatus(reportStatuses.slips)}
        </div>
      </div>
    </div>
  );
}

export default BniConnectBanner;
