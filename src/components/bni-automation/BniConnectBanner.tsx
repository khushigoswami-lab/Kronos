"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { AlertCircle } from "lucide-react";
import { cn } from "@/lib/utils";

interface BniConnectBannerProps {
  chapterId: string | null;
}

type Status = "loading" | "connected" | "not-connected";

export function BniConnectBanner({ chapterId }: BniConnectBannerProps) {
  const [status, setStatus] = useState<Status>("loading");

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
        "relative w-full rounded-lg border border-status-warning/20 bg-status-warning/10 px-4 py-3 text-sm text-status-warning-text shadow-sm",
        "flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between sm:gap-4",
      )}
    >
      <div className="flex items-start gap-2 sm:items-center">
        <AlertCircle className="h-4 w-4 flex-shrink-0 mt-0.5 sm:mt-0" aria-hidden="true" />
        <p className="leading-snug">Connect your BNI account to start pulling your chapter&apos;s data</p>
      </div>
      <Link
        href="/settings"
        className="shrink-0 self-end rounded-md border border-status-warning-text/30 px-3 py-1 text-xs font-medium text-status-warning-text hover:bg-status-warning/20 transition-colors sm:self-auto"
      >
        Connect Now
      </Link>
    </div>
  );
}

export default BniConnectBanner;
