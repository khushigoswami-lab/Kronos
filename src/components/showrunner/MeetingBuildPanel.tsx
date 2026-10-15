"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { DatePicker } from "@/components/ui/date-picker";
import { Label } from "@/components/ui/label";
import { Download, Loader2, Play, Hammer, Eye } from "lucide-react";
import { toast } from "sonner";
import {
  useMeetingBuilds,
  useStartMeetingBuild,
  useAdvanceMeetingBuild,
  type MeetingBuild,
  type MeetingBuildStatus,
} from "@/hooks/useShowrunner";
import { usePptAutoGenerate } from "@/hooks/usePptAutoGenerate";
import { PptGenerationProgress } from "@/components/ppt/PptGenerationProgress";
import { PptNumberingRefreshError } from "@/lib/ppt/refresh-chapter-reads";
import { isPptMeetingDate } from "@/lib/ppt/generation-progress";

const STATUS_META: Record<MeetingBuildStatus, { label: string; variant: "outline" | "green" | "orange" | "secondary" }> = {
  PLANNED: { label: "Planned", variant: "outline" },
  BUILDING: { label: "Building", variant: "orange" },
  READY: { label: "Ready", variant: "secondary" },
  REVIEWED: { label: "Reviewed", variant: "green" },
};

/** Next forward transition per build status, for the action button. */
const NEXT_ACTION: Partial<Record<MeetingBuildStatus, MeetingBuildStatus>> = {
  PLANNED: "BUILDING",
  BUILDING: "READY",
  READY: "REVIEWED",
};

export function MeetingBuildPanel({ chapterId }: { chapterId: string }) {
  const { data, isLoading, isError } = useMeetingBuilds(chapterId);
  const startBuild = useStartMeetingBuild(chapterId);
  const advanceBuild = useAdvanceMeetingBuild(chapterId);
  const { progress, isGenerating, generate, resume, clearProgress } = usePptAutoGenerate();
  const [numberingRefreshError, setNumberingRefreshError] = useState<string | null>(null);
  const resumedScopeRef = useRef<string | null>(null);
  const activeDateRef = useRef<string | null>(null);
  const activeChapterRef = useRef(chapterId);
  const observedPickerRef = useRef("");

  const [meetingDate, setMeetingDate] = useState<string>("");
  const [lastGeneratedMeetingDate, setLastGeneratedMeetingDate] = useState<string | null>(null);

  const canManage = data?.canManage ?? false;
  const builds = useMemo(() => data?.data ?? [], [data?.data]);
  const reviewableBuilds = builds.filter(
    (build) => build.status === "READY" || build.status === "REVIEWED",
  );

  useEffect(() => {
    if (!resume) return;
    if (activeChapterRef.current !== chapterId) {
      activeChapterRef.current = chapterId;
      activeDateRef.current = null;
      resumedScopeRef.current = null;
    }
    // Only a changed picker expresses new intent. A builds refetch must keep
    // the row date chosen by generateForMeetingDate ahead of an older picker.
    const pickerChanged = observedPickerRef.current !== meetingDate;
    observedPickerRef.current = meetingDate;
    let date = pickerChanged ? meetingDate : activeDateRef.current ?? meetingDate;
    if (!date) {
      try {
        const storedBuilds = builds.filter((build) => localStorage.getItem(`ppt-generation:${chapterId}:${build.meetingDate}`));
        date = (storedBuilds.find((build) => build.status === "BUILDING") ?? storedBuilds[0])?.meetingDate ?? "";
      } catch {
        // Storage is optional; an explicit date can still be submitted.
      }
    }
    const scope = `${chapterId}:${date}`;
    if (resumedScopeRef.current === scope) return;
    resumedScopeRef.current = scope;
    setNumberingRefreshError(null);
    if (!date) {
      activeDateRef.current = null;
      setLastGeneratedMeetingDate(null);
      clearProgress?.();
      return;
    }
    activeDateRef.current = date;
    setLastGeneratedMeetingDate(date);
    void resume({ chapterId, meetingDate: date }).catch(error => {
      if (error instanceof PptNumberingRefreshError) setNumberingRefreshError(error.message);
      // Other failures are sanitized and rendered by the shared job hook.
    });
  }, [builds, chapterId, clearProgress, meetingDate, resume]);

  const generateForMeetingDate = async (date: string) => {
    setNumberingRefreshError(null);
    activeDateRef.current = date;
    resumedScopeRef.current = `${chapterId}:${date}`;
    setLastGeneratedMeetingDate(date);
    await generate({ meetingDate: date, weeklyMembers: [], chapterId });
  };

  const handleStart = async () => {
    if (!isPptMeetingDate(meetingDate)) {
      toast.error("Pick a valid meeting date first");
      return;
    }
    try {
      const result = await startBuild.mutateAsync(meetingDate);
      const build = result.data;
      const generatedMeetingDate = build.meetingDate || meetingDate;
      await generateForMeetingDate(generatedMeetingDate);
      await advanceBuild.mutateAsync({ buildId: build.id, status: "READY" });
      toast.success("PPT generated and build marked ready");
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return;
      toast.error(error instanceof Error ? error.message : "Failed to start build");
    }
  };

  const handleAdvance = async (build: MeetingBuild) => {
    const next = NEXT_ACTION[build.status];
    if (!next || next === "PLANNED") return;
    try {
      if (next === "BUILDING") {
        await advanceBuild.mutateAsync({ buildId: build.id, status: "BUILDING" });
        await generateForMeetingDate(build.meetingDate);
        await advanceBuild.mutateAsync({ buildId: build.id, status: "READY" });
        toast.success("PPT generated and build marked ready");
        return;
      }
      if (next === "READY") {
        await generateForMeetingDate(build.meetingDate);
        await advanceBuild.mutateAsync({ buildId: build.id, status: "READY" });
        toast.success("PPT generated and build marked ready");
        return;
      }
      await advanceBuild.mutateAsync({ buildId: build.id, status: next });
      toast.success(
        next === "REVIEWED"
          ? "Presentation marked reviewed"
          : "Build started",
      );
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return;
      toast.error(error instanceof Error ? error.message : "Failed to update build");
    }
  };

  const handleRegenerate = async (build: MeetingBuild) => {
    try {
      await generateForMeetingDate(build.meetingDate);
      toast.success("PPT regenerated");
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return;
      toast.error(error instanceof Error ? error.message : "Failed to generate deck");
    }
  };

  const isBusy = startBuild.isPending || advanceBuild.isPending || isGenerating;
  const hasReviewDeck =
    progress.phase === "done" && progress.downloadUrl && progress.filename;
  const canReviewGeneratedDeck = (build: MeetingBuild) => {
    if (!hasReviewDeck) return false;
    if (lastGeneratedMeetingDate) return lastGeneratedMeetingDate === build.meetingDate;
    return reviewableBuilds.length === 1 && reviewableBuilds[0]?.meetingDate === build.meetingDate;
  };
  const reviewBuild = builds.find(canReviewGeneratedDeck);
  const handleRetry = async () => {
    const date = activeDateRef.current ?? meetingDate;
    const build = builds.find((candidate) => candidate.meetingDate === date);
    if (build && (build.status === "PLANNED" || build.status === "BUILDING")) await handleAdvance(build);
    else if (build) await handleRegenerate(build);
    else if (date) {
      try { await generateForMeetingDate(date); }
      catch { toast.error("Failed to generate deck"); }
    }
  };

  return (
    <Card>
      <CardHeader className="pb-3">
        <div>
          <CardTitle className="text-base">Meeting Build</CardTitle>
          <CardDescription>
            Start the meeting build and advance it to reviewed.
          </CardDescription>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        {numberingRefreshError && <p role="alert" className="text-sm text-destructive">{numberingRefreshError}</p>}
        {progress.phase !== "idle" && (
          <PptGenerationProgress progress={progress} variant="compact" onRetry={canManage ? handleRetry : undefined} showDownload={!reviewBuild} downloadLabel="Review deck" />
        )}
        {canManage && (
          <div className="space-y-2 rounded-md border border-border/60 p-3">
            <Label htmlFor="build-meeting-date" className="text-xs text-muted-foreground">
              Meeting date
            </Label>
            <div className="flex items-end gap-2">
              <DatePicker
                value={meetingDate}
                onChange={setMeetingDate}
                disabled={isBusy}
                placeholder="Pick a date"
                className="flex-1"
              />
              <Button onClick={handleStart} disabled={isBusy} className="gap-2">
                {startBuild.isPending ? (
                  <Loader2 className="h-4 w-4 motion-safe:animate-spin" aria-hidden="true" />
                ) : (
                  <Play className="h-4 w-4" aria-hidden="true" />
                )}
                Start build
              </Button>
            </div>
          </div>
        )}

        {isLoading && (
          <div className="flex items-center justify-center py-8">
            <Loader2 className="h-6 w-6 motion-safe:animate-spin text-muted-foreground" aria-hidden="true" />
          </div>
        )}
        {isError && (
          <p className="text-sm text-destructive py-6 text-center" role="alert">
            Could not load meeting builds. Try refreshing the page.
          </p>
        )}
        {!isLoading && !isError && builds.length === 0 && (
          <p className="text-sm text-muted-foreground py-6 text-center">
            No builds yet — start one above.
          </p>
        )}
        {!isLoading && !isError && builds.length > 0 && (
          <div className="space-y-1.5">
            {builds.map((build) => {
              const meta = STATUS_META[build.status];
              const next = canManage ? NEXT_ACTION[build.status] : undefined;
              return (
                <div
                  key={build.id}
                  data-testid={`meeting-build-row-${build.id}`}
                  className="flex items-center gap-3 rounded-md border border-border/60 px-3 py-2"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-sm font-medium">
                        {new Date(`${build.meetingDate}T00:00:00`).toLocaleDateString(
                          undefined,
                          { weekday: "short", day: "numeric", month: "short" },
                        )}
                      </span>
                      <Badge variant={meta.variant} className="text-[10px] px-1.5 py-0 h-4 font-normal">
                        {meta.label}
                      </Badge>
                    </div>
                    {build.status === "BUILDING" && build.startedAt && (
                      <p className="text-[11px] text-muted-foreground mt-0.5">
                        Started {new Date(build.startedAt).toLocaleString()}
                      </p>
                    )}
                    {build.status === "READY" && build.readyAt && (
                      <p className="text-[11px] text-muted-foreground mt-0.5">
                        Ready {new Date(build.readyAt).toLocaleString()}
                      </p>
                    )}
                    {build.status === "REVIEWED" && build.reviewedAt && (
                      <p className="text-[11px] text-muted-foreground mt-0.5">
                        Reviewed {new Date(build.reviewedAt).toLocaleString()}
                      </p>
                    )}
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    {reviewBuild?.id === build.id && (
                        <a
                          href={progress.downloadUrl ?? undefined}
                          download={progress.filename ?? undefined}
                          className="inline-flex min-h-11 items-center gap-1.5 rounded-md border border-input bg-background px-3 text-sm font-medium shadow-sm transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          <Download className="h-3.5 w-3.5" aria-hidden="true" />
                          Review deck
                        </a>
                      )}
                    {(build.status === "READY" || build.status === "REVIEWED") &&
                      canManage && (
                        <Button
                          variant="outline"
                          size="sm"
                          className="shrink-0 gap-1.5"
                          onClick={() => handleRegenerate(build)}
                          disabled={isBusy}
                        >
                          {isGenerating ? (
                            <Loader2 className="h-3.5 w-3.5 motion-safe:animate-spin" aria-hidden="true" />
                          ) : (
                            <Hammer className="h-3.5 w-3.5" aria-hidden="true" />
                          )}
                          Generate deck
                        </Button>
                      )}
                    {next && (
                      <Button
                        variant="outline"
                        size="sm"
                        className="shrink-0 gap-1.5"
                        onClick={() => handleAdvance(build)}
                        disabled={isBusy}
                      >
                        {next === "BUILDING" ? (
                          <Play className="h-3.5 w-3.5" aria-hidden="true" />
                        ) : next === "READY" ? (
                          <Hammer className="h-3.5 w-3.5" aria-hidden="true" />
                        ) : (
                          <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                        )}
                        {next === "BUILDING"
                          ? "Start"
                          : next === "READY"
                            ? "Generate deck"
                            : "Mark reviewed"}
                      </Button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
