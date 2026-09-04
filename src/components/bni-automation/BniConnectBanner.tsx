"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { AlertCircle, Loader2, CheckCircle2 } from "lucide-react";
import { cn } from "@/lib/utils";

interface BniConnectBannerProps {
  chapterId: string | null;
}

type Status = "loading" | "connected" | "not-connected";

export function BniConnectBanner({ chapterId }: BniConnectBannerProps) {
  const [status, setStatus] = useState<Status>("loading");
  const [reportStatuses, setReportStatuses] = useState<{
    palms: "pending" | "success" | "error";
    sponsor: "pending" | "success" | "error";
    slips: "pending" | "success" | "error";
  }>({
    palms: "pending",
    sponsor: "pending",
    slips: "pending",
  });

  useEffect(() => {
    if (!chapterId) {
      setStatus("loading");
      return;
    }

    let cancelled = false;
    setStatus("loading");

    fetch(`/api/chapters/${chapterId}/bni-credentials/status`)
      .then(async (response) => {
        if (cancelled) return;
        if (!response.ok) {
          // 404 (no credential row) or any other error — treat as not connected.
          setStatus("not-connected");
          return;
        }
        const data = await response.json();
        setStatus(data.isValidated === true ? "connected" : "not-connected");
      })
      .catch(() => {
        if (!cancelled) setStatus("not-connected");
      });

    fetch(`/api/chapters/${chapterId}/bni-fetch/status`)
      .then(async (res) => {
        if (cancelled || !res.ok) return;
        const fetchDetails = await res.json();
        const palms = fetchDetails.lastFetchByType?.PALMS?.success ? "success" : "pending";
        const sponsor = fetchDetails.lastFetchByType?.SPONSOR?.success ? "success" : "pending";
        const slips = fetchDetails.lastFetchByType?.SLIPS_AUDIT?.success ? "success" : "pending";
        setReportStatuses({
          palms: palms as "pending" | "success" | "error",
          sponsor: sponsor as "pending" | "success" | "error",
          slips: slips as "pending" | "success" | "error",
        });
      })
      .catch(() => {
        // Fallback: keep default pending status
      });

    return () => {
      cancelled = true;
    };
  }, [chapterId]);

  if (!chapterId || status === "loading" || status === "connected") {
    return null;
  }

  return (
    <div
      role="status"
      data-testid="bni-connect-banner"
      className={cn(
        "relative w-full rounded-lg border border-status-warning/20 bg-status-warning/10 p-4 text-sm text-status-warning-text shadow-sm space-y-3",
      )}
    >
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
        <div className="flex items-start gap-2.5 sm:items-center">
          <AlertCircle className="h-4 w-4 flex-shrink-0 mt-0.5 sm:mt-0" aria-hidden="true" />
          <p className="leading-snug font-medium">Connect your BNI account to start pulling your chapter&apos;s data</p>
        </div>
        <Link
          href="/settings"
          className="shrink-0 self-end rounded-md border border-status-warning-text/30 px-3 py-1 text-xs font-semibold text-status-warning-text hover:bg-status-warning/20 transition-colors sm:self-auto"
        >
          Connect Now
        </Link>
      </div>

      {/* Progress Cards */}
      <div className="grid grid-cols-3 gap-2 pt-2 border-t border-status-warning-text/20">
        <div className="rounded-md bg-background/80 dark:bg-background/40 p-2.5 text-center text-xs border border-border">
          <span className="font-medium block mb-1 text-foreground">PALMS Report</span>
          {reportStatuses.palms === "success" ? (
            <span className="text-emerald-600 font-semibold flex items-center justify-center gap-1">
              <CheckCircle2 className="h-3.5 w-3.5" /> Connected
            </span>
          ) : (
            <span className="text-muted-foreground flex items-center justify-center gap-1">
              <Loader2 className="h-3 w-3 animate-spin" /> In Progress
            </span>
          )}
        </div>
        <div className="rounded-md bg-background/80 dark:bg-background/40 p-2.5 text-center text-xs border border-border">
          <span className="font-medium block mb-1 text-foreground">Sponsor Report</span>
          {reportStatuses.sponsor === "success" ? (
            <span className="text-emerald-600 font-semibold flex items-center justify-center gap-1">
              <CheckCircle2 className="h-3.5 w-3.5" /> Connected
            </span>
          ) : (
            <span className="text-muted-foreground flex items-center justify-center gap-1">
              <Loader2 className="h-3 w-3 animate-spin" /> In Progress
            </span>
          )}
        </div>
        <div className="rounded-md bg-background/80 dark:bg-background/40 p-2.5 text-center text-xs border border-border">
          <span className="font-medium block mb-1 text-foreground">Slips Audit</span>
          {reportStatuses.slips === "success" ? (
            <span className="text-emerald-600 font-semibold flex items-center justify-center gap-1">
              <CheckCircle2 className="h-3.5 w-3.5" /> Connected
            </span>
          ) : (
            <span className="text-muted-foreground flex items-center justify-center gap-1">
              <Loader2 className="h-3 w-3 animate-spin" /> In Progress
            </span>
          )}
        </div>
      </div>
    </div>
  );
}

export default BniConnectBanner;
