"use client";

import { useEffect, useId, useState } from "react";
import { Loader2, CheckCircle2, AlertCircle, Download, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DeckWarnings } from "./DeckWarnings";
import { formatElapsed } from "./GenerationElapsed";
import { describeGeneration, generationElapsed, type GenerationView } from "@/lib/ppt/generation-progress";
import { cn } from "@/lib/utils";

export interface PptGenerationProgressProps {
  progress: GenerationView;
  onRetry?: () => void;
  variant?: "default" | "compact";
  className?: string;
  leavePageNote?: string;
  downloadLabel?: string;
  showDownload?: boolean;
}

export function PptGenerationProgress({
  progress,
  onRetry,
  variant = "default",
  className,
  leavePageNote,
  downloadLabel = "Download Deck (ZIP)",
  showDownload = true,
}: PptGenerationProgressProps) {
  const headlineId = useId();
  const isWorking =
    progress.phase === "queued" ||
    progress.phase === "rendering" ||
    progress.phase === "packaging";

  const lifecycleKey = progress.submittedAtMs ?? progress.jobId ?? null;
  const [clock, setClock] = useState(() => ({
    lifecycleKey, isWorking, observedAt: Date.now(), now: Date.now(),
  }));
  const elapsedMs = generationElapsed(progress, clock.now, clock.observedAt);
  const showElapsed = isWorking && !progress.isResuming;
  const retryDisabled = progress.phase === "error" && (progress.retryAvailableAtMs ?? 0) > clock.now;

  useEffect(() => {
    // A terminal card may stay mounted for hours. Observe new work immediately,
    // keeping the fallback start through queued/rendering/packaging changes.
    const now = Date.now();
    setClock((previous) => ({ lifecycleKey, isWorking, now,
      observedAt: previous.lifecycleKey !== lifecycleKey || (!previous.isWorking && isWorking)
        ? now : previous.observedAt,
    }));
    if (!isWorking && (!progress.retryAvailableAtMs || progress.retryAvailableAtMs <= now)) return;
    const interval = window.setInterval(() => {
      setClock((previous) => ({ ...previous, now: Date.now() }));
      if (!isWorking && Date.now() >= (progress.retryAvailableAtMs ?? 0)) window.clearInterval(interval);
    }, 1000);
    return () => window.clearInterval(interval);
  }, [isWorking, lifecycleKey, progress.retryAvailableAtMs]);

  const stageInfo = describeGeneration(progress, elapsedMs);
  const readyDetails = [
    progress.slidesCount ? `${progress.slidesCount} slides` : "",
    progress.artifactSize ? `${Math.round(progress.artifactSize / (progress.artifactSize >= 1_000_000 ? 1_000_000 : 1_000))} ${progress.artifactSize >= 1_000_000 ? "MB" : "KB"}` : "",
    progress.completedAt && (progress.startedAt || progress.createdAt) ? `built in ${formatElapsed(elapsedMs)}` : "",
  ].filter(Boolean).join(" . ");
  const detail = progress.phase === "done"
    ? `${readyDetails || "Your presentation file is ready to download"}.${progress.expiresAt ? ` Available until ${new Date(progress.expiresAt).toLocaleString()}.` : ""}`
    : stageInfo.detail;
  const leaveNote = leavePageNote || (progress.isPreparing
    ? "Keep this page open until your deck is queued on the server."
    : progress.canResume === false
    ? "Your deck keeps building on the server, but this browser couldn't save a link. Keep this page open to download it."
    : `You can leave this page. Your deck keeps building on the server. Come back to this page on this computer and pick the same meeting date; the Download button will be here until ${progress.expiresAt ? new Date(progress.expiresAt).toLocaleString() : "the expiry shown on the ready card"}.`);

  if (progress.phase === "idle" && !progress.error && !progress.downloadUrl) {
    return null;
  }

  // ── Compact Variant ──
  if (variant === "compact") {
    return (
      <div
        className={cn("min-w-0 rounded-md border bg-card p-3 text-card-foreground space-y-2 text-sm break-words", className)}
        role={progress.phase === "error" ? "alert" : undefined}
      >
        <div className="flex flex-wrap items-center gap-2">
            {isWorking && (
            <Loader2 className="h-3.5 w-3.5 motion-safe:animate-spin text-primary shrink-0" aria-hidden="true" />
            )}
            {progress.phase === "done" && <CheckCircle2 className="h-4 w-4 text-status-success-text shrink-0" aria-hidden="true" />}
            <span id={headlineId} data-testid="generate-status-line" role={progress.phase === "error" ? undefined : "status"} aria-live={progress.phase === "error" ? undefined : "polite"} aria-atomic="true" className="text-base font-medium text-foreground">
              {stageInfo.headline}
            </span>
            {showElapsed && (
            <span className="text-muted-foreground tabular-nums font-mono">
              Elapsed {formatElapsed(elapsedMs)}
            </span>
            )}
        </div>
        {progress.phase !== "error" && <p className="text-muted-foreground">{detail}</p>}
        {isWorking && <p className="text-muted-foreground">Usually takes about 3 to 4 minutes.</p>}
        {isWorking && <p className="text-muted-foreground">{leaveNote}</p>}
        <DeckWarnings warnings={progress.warnings} />
        {progress.phase === "done" && progress.downloadUrl && showDownload && (
            <a
              href={progress.downloadUrl}
              download={progress.filename ?? undefined}
              className="min-h-11 font-medium text-foreground underline inline-flex items-center gap-2 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              {downloadLabel}
            </a>
        )}
        {progress.phase === "done" && progress.downloadUrl && (
          <>
            <p className="text-muted-foreground">Unzip the file, then open main.pptx. Keep the presentations folder next to it.</p>
            <p className="text-muted-foreground">Your browser downloads the file next. Large files can take a minute.</p>
          </>
        )}
        {progress.phase === "error" && (
          <div className="flex flex-wrap items-center gap-2 rounded-md border border-status-error-border bg-status-error p-2 text-status-error-text">
            <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>{detail}</span>
            {onRetry && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={onRetry}
                disabled={retryDisabled}
                className="min-h-11 text-sm shrink-0"
              >
                <RotateCcw className="h-3 w-3 mr-1" /> Try Again
              </Button>
            )}
          </div>
        )}
      </div>
    );
  }

  // ── Default Card Variant ──
  return (
    <div
      className={cn(
        "min-w-0 break-words rounded-lg border bg-card text-card-foreground p-4 space-y-3 min-h-[120px] flex flex-col justify-between shadow-sm",
        className
      )}
    >
      <div className="space-y-2" role={progress.phase === "error" ? "alert" : undefined}>
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="flex items-center gap-2">
            {isWorking && (
              <Loader2 className="h-4 w-4 motion-safe:animate-spin text-primary shrink-0" aria-hidden="true" />
            )}
            {progress.phase === "done" && (
              <CheckCircle2 className="h-4 w-4 text-status-success-text shrink-0" aria-hidden="true" />
            )}
            {progress.phase === "error" && (
              <AlertCircle className="h-4 w-4 text-status-error-text shrink-0" aria-hidden="true" />
            )}
            <h4
              id={headlineId}
              data-testid="generate-status-line"
              role={progress.phase === "error" ? undefined : "status"}
              aria-live={progress.phase === "error" ? undefined : "polite"}
              aria-atomic="true"
              className="text-base font-semibold text-foreground"
            >
              {stageInfo.headline}
            </h4>
          </div>

          {showElapsed && (
            <span className="text-sm text-muted-foreground tabular-nums font-mono">
              Elapsed {formatElapsed(elapsedMs)}
            </span>
          )}
        </div>

        <p className={cn("text-sm leading-relaxed", progress.phase === "error" ? "rounded-md border border-status-error-border bg-status-error p-3 text-status-error-text" : "text-muted-foreground")}>
          {detail}
        </p>
        {isWorking && <p className="text-sm text-muted-foreground">Usually takes about 3 to 4 minutes.</p>}
      </div>

      {isWorking && (
        <p className="text-sm text-muted-foreground border-t pt-2">
          {leaveNote}
        </p>
      )}

      <DeckWarnings warnings={progress.warnings} />
      {progress.phase === "done" && progress.downloadUrl && showDownload && (
        <div className="space-y-2 pt-1 border-t">
          <Button asChild variant="outline" className="min-h-11 w-full sm:w-auto gap-2" size="default">
            <a href={progress.downloadUrl} download={progress.filename ?? undefined}>
              <Download className="h-4 w-4" aria-hidden="true" />
              {downloadLabel}
            </a>
          </Button>
          <p className="text-sm text-muted-foreground">
            Unzip the file, then open main.pptx. Keep the presentations folder next to it.
          </p>
          <p className="text-sm text-muted-foreground">
            Your browser downloads the file next. Large files can take a minute.
          </p>
        </div>
      )}

      {progress.phase === "error" && onRetry && (
        <div className="pt-1 border-t flex justify-end">
          <Button type="button" variant="outline" size="sm" onClick={onRetry} disabled={retryDisabled} className="min-h-11 text-sm gap-1.5">
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            Try Again
          </Button>
        </div>
      )}

    </div>
  );
}
