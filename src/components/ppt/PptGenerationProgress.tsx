"use client";

import { useEffect, useState, useMemo } from "react";
import { Loader2, CheckCircle2, AlertCircle, Download, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DeckWarnings } from "./DeckWarnings";
import { formatElapsed } from "./GenerationElapsed";
import type { GenerateProgress } from "@/hooks/usePptGenerationJob";
import { cn } from "@/lib/utils";

export interface PptGenerationProgressProps {
  progress: GenerateProgress;
  onRetry?: () => void;
  variant?: "default" | "compact";
  className?: string;
  leavePageNote?: string;
  downloadLabel?: string;
}

export function PptGenerationProgress({
  progress,
  onRetry,
  variant = "default",
  className,
  leavePageNote,
  downloadLabel = "Download Deck (ZIP)",
}: PptGenerationProgressProps) {
  const [elapsedMs, setElapsedMs] = useState(0);

  const isWorking =
    progress.phase === "queued" ||
    progress.phase === "rendering" ||
    progress.phase === "packaging";

  useEffect(() => {
    if (!isWorking) {
      if (progress.phase === "idle") setElapsedMs(0);
      return;
    }
    const startedAt = Date.now() - elapsedMs;
    const interval = window.setInterval(() => {
      setElapsedMs(Date.now() - startedAt);
    }, 1000);
    return () => window.clearInterval(interval);
  }, [isWorking]);

  const isTakingLong = isWorking && elapsedMs > 360_000;
  const isReconnecting = (progress.phaseLabel || "").toLowerCase().includes("reconnect");

  const stageInfo = useMemo(() => {
    if (progress.phase === "error") {
      return {
        headline: "We Couldn't Finish Your Deck",
        detail: progress.error || "Something went wrong while building your deck. Try Again.",
      };
    }
    if (progress.phase === "done") {
      const slides = progress.slidesCount ? `${progress.slidesCount} slides` : "Ready";
      const built = elapsedMs > 0 ? `built in ${formatElapsed(elapsedMs)}` : "";
      const details = [slides, built].filter(Boolean).join(" · ");
      return {
        headline: "Your Deck Is Ready",
        detail: details ? `${details}.` : "Your presentation file is ready to download.",
      };
    }
    if (isReconnecting) {
      return {
        headline: "Reconnecting...",
        detail: "We lost contact with the server. Your deck is still being built here.",
      };
    }
    if (isTakingLong) {
      return {
        headline: "Taking Longer Than Usual",
        detail: "Your deck is still being built. You can keep waiting or leave this page.",
      };
    }
    if (progress.phase === "queued") {
      return {
        headline: progress.phaseLabel || "Queued",
        detail: "Another deck is being built. Yours starts as soon as it finishes.",
      };
    }
    if (progress.phase === "rendering") {
      return {
        headline: progress.phaseLabel || "Building Your Slides",
        detail: "This is the longest step. Photos, logos and videos are added as each slide is built.",
      };
    }
    if (progress.phase === "packaging") {
      return {
        headline: progress.phaseLabel || "Packaging",
        detail: `Checking the file and adding linked PowerPoint files.${
          progress.slidesCount ? ` ${progress.slidesCount} slides.` : ""
        }`,
      };
    }
    return {
      headline: progress.phaseLabel || "Collecting Your Meeting Data",
      detail: "Reading members, roles and slide settings. This takes a few seconds.",
    };
  }, [progress.phase, progress.phaseLabel, progress.error, progress.slidesCount, isTakingLong, isReconnecting, elapsedMs]);

  if (progress.phase === "idle" && !progress.error && !progress.downloadUrl) {
    return null;
  }

  // ── Compact Variant ──
  if (variant === "compact") {
    return (
      <div
        className={cn("flex flex-wrap items-center gap-2 text-xs", className)}
        role="status"
        aria-live="polite"
      >
        {isWorking && (
          <>
            <Loader2 className="h-3.5 w-3.5 motion-safe:animate-spin text-primary shrink-0" aria-hidden="true" />
            <span data-testid="generate-status-line" className="font-medium text-foreground">
              {stageInfo.headline}
            </span>
            <span className="text-muted-foreground tabular-nums font-mono">
              Elapsed {formatElapsed(elapsedMs)}
            </span>
          </>
        )}
        {progress.phase === "done" && progress.downloadUrl && (
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 shrink-0" aria-hidden="true" />
            <span data-testid="generate-status-line" className="font-medium text-foreground">
              Ready
            </span>
            <a
              href={progress.downloadUrl}
              download={progress.filename ?? undefined}
              className="font-medium text-primary hover:underline inline-flex items-center gap-1 ml-1"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              {downloadLabel}
            </a>
          </div>
        )}
        {progress.phase === "error" && (
          <div className="flex items-center gap-2 text-status-error-text" role="alert">
            <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span data-testid="generate-status-line">{progress.error || "Generation failed"}</span>
            {onRetry && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={onRetry}
                className="h-6 px-2 text-xs ml-1"
              >
                <RotateCcw className="h-3 w-3 mr-1" /> Try Again
              </Button>
            )}
          </div>
        )}
        <DeckWarnings warnings={progress.warnings} />
      </div>
    );
  }

  // ── Default Card Variant ──
  return (
    <div
      className={cn(
        "rounded-lg border bg-card p-4 space-y-3 min-h-[120px] flex flex-col justify-between shadow-sm",
        className
      )}
    >
      <div className="space-y-2">
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2">
            {isWorking && (
              <Loader2 className="h-4 w-4 motion-safe:animate-spin text-primary shrink-0" aria-hidden="true" />
            )}
            {progress.phase === "done" && (
              <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" aria-hidden="true" />
            )}
            {progress.phase === "error" && (
              <AlertCircle className="h-4 w-4 text-status-error-text shrink-0" aria-hidden="true" />
            )}
            <h4
              id="ppt-loader-headline"
              data-testid="generate-status-line"
              role="status"
              aria-live="polite"
              className="text-sm font-semibold text-foreground"
            >
              {stageInfo.headline}
            </h4>
          </div>

          {isWorking && (
            <span className="text-xs text-muted-foreground tabular-nums font-mono">
              Elapsed {formatElapsed(elapsedMs)}
            </span>
          )}
        </div>

        <p className="text-xs text-muted-foreground leading-relaxed">
          {stageInfo.detail}
        </p>
      </div>

      {isWorking && (
        <p className="text-[11px] text-muted-foreground border-t pt-2">
          {leavePageNote ||
            "You can leave this page. Your deck keeps building on the server. Come back to this page and the Download button will be ready."}
        </p>
      )}

      {progress.phase === "done" && progress.downloadUrl && (
        <div className="space-y-2 pt-1 border-t">
          <Button asChild className="w-full sm:w-auto gap-2" size="default">
            <a href={progress.downloadUrl} download={progress.filename ?? undefined}>
              <Download className="h-4 w-4" aria-hidden="true" />
              {downloadLabel}
            </a>
          </Button>
          <p className="text-[11px] text-muted-foreground">
            Unzip the file, then open main.pptx. Keep the presentations folder next to it.
          </p>
        </div>
      )}

      {progress.phase === "error" && onRetry && (
        <div className="pt-1 border-t flex justify-end">
          <Button type="button" variant="outline" size="sm" onClick={onRetry} className="gap-1.5">
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            Try Again
          </Button>
        </div>
      )}

      <DeckWarnings warnings={progress.warnings} />
    </div>
  );
}
