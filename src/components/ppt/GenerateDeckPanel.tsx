"use client";

import { useEffect, useMemo, useState } from "react";
import { nextWednesday } from "date-fns";
import { Download, Loader2, Zap } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { DatePicker } from "@/components/ui/date-picker";
import { Label } from "@/components/ui/label";
import { useChapterContext } from "@/contexts/ChapterContext";
import { usePptAutoGenerate } from "@/hooks/usePptAutoGenerate";

function toIsoDate(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export interface GenerateDeckPanelProps {
  meetingDate?: string;
  onGenerated?: () => Promise<void> | void;
}

export function GenerateDeckPanel({
  meetingDate: lockedMeetingDate,
  onGenerated,
}: GenerateDeckPanelProps = {}) {
  const defaultIso = useMemo(() => toIsoDate(nextWednesday(new Date())), []);
  const [selectedMeetingDate, setSelectedMeetingDate] = useState(defaultIso);
  const meetingDate = lockedMeetingDate ?? selectedMeetingDate;
  const isDateLocked = Boolean(lockedMeetingDate);
  const { selectedChapterId } = useChapterContext();
  const { progress, isGenerating, generate, resume, reset } = usePptAutoGenerate();

  useEffect(() => {
    if (!selectedChapterId || !meetingDate) {
      reset();
      return;
    }
    void resume({ chapterId: selectedChapterId, meetingDate }).catch(() => {
      // The hook owns the sanitized resume error shown by the panel.
    });
  }, [meetingDate, reset, resume, selectedChapterId]);

  const handleGenerate = async () => {
    if (!meetingDate) {
      toast.error("Pick a meeting date first");
      return;
    }
    if (!selectedChapterId) {
      toast.error("Select a chapter first");
      return;
    }
    try {
      const result = await generate({
        meetingDate,
        weeklyMembers: [],
        chapterId: selectedChapterId,
      });
      await onGenerated?.();
      toast.success(`ZIP ready with ${result.slidesCount} slides`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "PPT generation failed. Please try again.");
    }
  };

  const showDownload =
    progress.phase === "done" && progress.downloadUrl && progress.filename;

  return (
    <Card>
      <CardContent className="pt-4 pb-4">
        <div className="flex flex-col sm:flex-row sm:items-end gap-3">
          <div className="flex-shrink-0 w-full sm:w-48">
            <Label htmlFor="generate-meeting-date" className="text-xs text-muted-foreground">
              Meeting date
            </Label>
            <DatePicker
              id="generate-meeting-date"
              value={meetingDate}
              onChange={setSelectedMeetingDate}
              placeholder="Pick a date"
              disabled={isGenerating || isDateLocked}
              className="mt-1.5"
            />
          </div>

          <Button
            type="button"
            onClick={handleGenerate}
            disabled={isGenerating}
            className="gap-2 sm:w-auto"
          >
            {isGenerating ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
            ) : (
              <Zap className="h-4 w-4" aria-hidden />
            )}
            Auto Generate PPT
          </Button>

          <div className="flex-1 min-w-0 flex flex-col justify-end gap-1">
            {progress.phaseLabel && progress.phase !== "error" && (
              <p
                className="text-xs text-muted-foreground"
                role="status"
                aria-live="polite"
                data-testid="generate-status-line"
              >
                {progress.phaseLabel}
              </p>
            )}
            {progress.phase === "error" && progress.error && (
              <p className="text-xs text-red-600" role="alert">
                {progress.error}
              </p>
            )}
            {showDownload && (
              <a
                href={progress.downloadUrl!}
                download={progress.filename!}
                className="text-xs font-medium text-emerald-600 hover:underline inline-flex items-center gap-1"
              >
                <Download className="h-3.5 w-3.5" /> Download ZIP
              </a>
            )}
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
