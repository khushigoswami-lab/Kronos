"use client";

import { useId, type ReactNode } from "react";
import { AlertCircle, CheckCircle2, Clock, Download, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { cn } from "@/lib/utils";
import { describeGeneration, type GenerationView } from "@/lib/ppt/generation-progress";

export interface PptGenerationProgressProps {
  progress: GenerationView;
  compact?: boolean;
  canResume?: boolean;
  onRetry?: () => void;
  warnings?: ReactNode;
  /** Surfaces with a retained download elsewhere suppress the link here. */
  showDownload?: boolean;
  /** Dialog and inline copies must have only one live announcer. */
  announce?: boolean;
}

/** Plain view-model in; no generation hook, fetch, storage or download side effects. */
export function PptGenerationProgress({ progress, compact = false, canResume = true, onRetry, warnings,
  showDownload = true, announce = true }: PptGenerationProgressProps) {
  const headlineId = useId();
  // Real hooks supply a clocked model. Minimal legacy mocks receive a stable
  // snapshot without introducing an independent clock into this component.
  const snapshotTime = progress.submittedAtMs ?? (progress.startedAt ? Date.parse(progress.startedAt) : 0);
  const view = progress.generation ?? describeGeneration(progress, snapshotTime);
  if (view.stage === "idle") return null;
  const failed = view.stage === "failed" || view.stage === "expired";
  const ready = view.stage === "ready";
  const percent = view.percent === null ? null : Math.round(view.percent);
  const milestone = percent === null || ready ? "" : percent >= 75 ? "About 75 percent." : percent >= 50 ? "About 50 percent." : percent >= 25 ? "About 25 percent." : "";
  const announcement = ready ? `${view.headline}. ${progress.slidesCount ?? ""} slides${progress.artifactSize ? `, ${Math.round(progress.artifactSize / 1e6)} megabytes` : ""}.` : `${view.headline}. ${milestone}`;
  const Icon = failed ? AlertCircle : ready ? CheckCircle2 : ["queued", "slow", "reconnecting"].includes(view.stage) ? Clock : Loader2;

  return (
    <section className={cn("min-w-0 rounded-lg border border-border bg-card text-foreground", compact ? "min-h-[100px] p-3" : "min-h-[210px] p-4",
      failed && "border-status-error-border bg-status-error text-status-error-text")}>
      {announce && !failed && <p className="sr-only" role="status" aria-live="polite" aria-atomic="true">{announcement}</p>}
      <div role={failed && announce ? "alert" : undefined} className="space-y-2 break-words">
        <div className="flex items-start gap-2">
          <Icon aria-hidden className={cn("mt-0.5 h-5 w-5 shrink-0", Icon === Loader2 && "motion-safe:animate-spin")} />
          <h3 id={headlineId} className="text-base font-semibold leading-6">{view.headline}</h3>
        </div>
        {(!compact || failed || ready || view.stage === "reconnecting" || view.stage === "slow") && view.detail &&
          <p className={cn("text-sm leading-6", !failed && "text-muted-foreground")}>{view.detail}</p>}
        {!failed && <>
          <Progress value={percent ?? undefined} aria-valuenow={percent ?? undefined} aria-labelledby={headlineId}
            aria-valuetext={`${view.headline}${percent !== null ? `, ${ready ? "" : "about "}${percent} percent` : ""}${view.timeLine ? `, ${view.timeLine.toLowerCase()}` : ""}`}
            className="border border-border bg-card [&>div]:motion-reduce:transition-none" />
          <div className="flex flex-wrap gap-x-3 gap-y-1 text-sm tabular-nums">
            {percent !== null && <span className="font-medium">{ready ? `${percent}%` : `About ${percent}%`}</span>}
            {view.timeLine && <span className="text-muted-foreground">{view.timeLine}</span>}
          </div>
          {!ready && percent !== null && <p className="text-sm text-muted-foreground">Estimate based on recent decks.</p>}
        </>}
        {!ready && !failed && <p className="text-sm text-muted-foreground">
          {canResume ? "You can leave this page. Your deck keeps building on the server. Come back to this page on this computer and pick the same meeting date to find the Download button." : "Keep this window open until the deck is ready."}
        </p>}
        {failed && view.reference && <p className="text-sm">Reference: {view.reference}. Quote this if you ask for help.</p>}
      </div>
      {warnings}
      {failed && onRetry && <Button type="button" variant="outline" onClick={onRetry} disabled={view.retrySeconds > 0}
        className="mt-3 min-h-[44px] cursor-pointer sm:min-h-0">
        {view.retrySeconds > 0 ? `Try Again in ${view.retrySeconds} seconds` : "Try Again"}
      </Button>}
      {ready && showDownload && progress.downloadUrl && <div className="mt-3 space-y-2">
        <Button asChild className="min-h-[44px] cursor-pointer sm:min-h-0">
          <a href={progress.downloadUrl} download={progress.filename ?? undefined}><Download aria-hidden />Download Deck (ZIP)</a>
        </Button>
        <p className="text-sm text-muted-foreground">Unzip the file, then open main.pptx. Keep the presentations folder next to it.</p>
        <p className="text-sm text-muted-foreground">Your browser downloads the file next. Large files can take a minute.</p>
      </div>}
    </section>
  );
}
