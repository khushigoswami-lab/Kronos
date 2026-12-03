"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useSession } from "next-auth/react";
import { AlertCircle, Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { maySeeSettingsNavigation } from "@/lib/roles/settings-navigation";

interface BniConnectBannerProps {
  chapterId: string | null;
}

type Status = "loading" | "connected" | "validating" | "validation-required" | "not-connected" | "error";
type ReportStatus = "pending" | "success" | "error" | "waiting";
type ReportType = "PALMS" | "SPONSOR" | "SLIPS_AUDIT" | "VISITOR";

const TOTAL_REPORTS = 3;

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

function useSafeSession() {
  try {
    // eslint-disable-next-line react-hooks/rules-of-hooks
    return useSession();
  } catch {
    return { data: null };
  }
}

export function BniConnectBanner({ chapterId }: BniConnectBannerProps) {
  const { data: session } = useSafeSession();
  const canSeeSettings = session?.user ? maySeeSettingsNavigation(session.user) : true;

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
        } else if (
          credData.hasValidationError ||
          Boolean(credData.validationError) ||
          credData.validationStatus === "FAILED"
        ) {
          setStatus("error");
          const rawError =
            typeof credData.validationError === "string" && credData.validationError.trim()
              ? credData.validationError.trim()
              : "Credential validation failed";
          setErrorMessage(rawError);
        } else if (["INITIALIZING", "LOGGING_IN", "VERIFYING_ACCESS"].includes(credData.validationStatus)) {
          setStatus("validating");
        } else {
          setStatus("validation-required");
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
    !canSeeSettings ||
    !chapterId ||
    status === "loading" ||
    (status === "connected" && !fetchStatusReady) ||
    (status === "connected" && allReportsFetched)
  ) {
    return null;
  }

  const isNotConnected = status === "not-connected";
  const isError = status === "error";
  const validationRequired = status === "validation-required";
  const showHeaderSpinner = !isNotConnected && !isError && hasActiveJob;
  const completedReports = [
    reportStatuses.palms,
    reportStatuses.sponsor,
    reportStatuses.slips,
  ].filter((s) => s === "success").length;
  const hasFailedReports = [
    reportStatuses.palms,
    reportStatuses.sponsor,
    reportStatuses.slips,
  ].some((s) => s === "error");

  const settingsHref = session?.user?.chapterSlug
    ? `/${session.user.chapterSlug}/settings?tab=automation`
    : "/settings";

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
              : validationRequired
              ? "Validate BNI credentials in Settings before enabling report fetches."
              : status === "validating"
              ? "BNI credentials are being validated..."
              : hasActiveJob
              ? "BNI account connected — pulling your chapter's data..."
              : "BNI account connected — waiting for first report fetch"}
          </p>
        </div>
        <Link
          href={settingsHref}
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

      {/* Progress bar — PALMS / Sponsor / Slips as one meter */}
      {status === "connected" && (
        <div className="pt-2 border-t border-status-warning-text/20 space-y-2">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="font-medium text-foreground">
              {completedReports} of {TOTAL_REPORTS} reports ready
            </span>
            {hasActiveJob && (
              <span className="text-muted-foreground flex items-center gap-1">
                <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
                Fetching…
              </span>
            )}
          </div>
          <div
            className="h-2 w-full overflow-hidden rounded-full bg-background/80 dark:bg-background/40 border border-border"
            role="progressbar"
            aria-valuenow={completedReports}
            aria-valuemin={0}
            aria-valuemax={TOTAL_REPORTS}
            aria-label="BNI report fetch progress"
          >
            <div
              className="h-full rounded-full bg-primary transition-[width] duration-300 ease-out"
              style={{ width: `${(completedReports / TOTAL_REPORTS) * 100}%` }}
            />
          </div>
          {hasFailedReports && (
            <p className="text-xs text-destructive">
              One or more reports failed — check Settings to retry.
            </p>
          )}
        </div>
      )}
    </div>
  );
}

export default BniConnectBanner;
