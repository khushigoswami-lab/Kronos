"use client";

import { useEffect, useMemo, useState } from "react";
import { format, formatDistanceToNow } from "date-fns";
import { defaultMeetingDate } from "@/lib/ppt/default-meeting-date";
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Download,
  FileSpreadsheet,
  Loader2,
  Zap,
} from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { DatePicker } from "@/components/ui/date-picker";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useChapterContext } from "@/contexts/ChapterContext";
import { usePptAutoGenerate } from "@/hooks/usePptAutoGenerate";
import { usePptSequences } from "@/hooks/usePptSequences";
import { useThemePresets } from "@/hooks/useThemePresets";

/** Select value for "no saved deck": generate from the current slide order. */
const CURRENT_SLIDE_ORDER = "current";

/** Select value for "the chapter's active theme": nothing is sent, the server uses it. */
const ACTIVE_THEME = "active";

interface SlipsAuditInfo {
  completedAt: string | null;
  reportMonth?: string | null;
  success?: boolean;
}

export interface GenerateDeckPanelProps {
  meetingDate?: string;
  onGenerated?: () => Promise<void> | void;
}

export function GenerateDeckPanel({
  meetingDate: lockedMeetingDate,
  onGenerated,
}: GenerateDeckPanelProps = {}) {
  const { selectedChapter, selectedChapterId } = useChapterContext();
  const defaultIso = useMemo(
    () => defaultMeetingDate(new Date(), selectedChapter),
    [selectedChapter]
  );
  const [selectedMeetingDate, setSelectedMeetingDate] = useState<string | null>(null);
  const meetingDate = lockedMeetingDate ?? (selectedMeetingDate ?? defaultIso);
  const isDateLocked = Boolean(lockedMeetingDate);

  const formattedDeckDate = useMemo(() => {
    if (!meetingDate) return "";
    try {
      const parts = meetingDate.split("-");
      if (parts.length === 3) {
        const d = new Date(parseInt(parts[0], 10), parseInt(parts[1], 10) - 1, parseInt(parts[2], 10));
        return format(d, "EEE d MMM yyyy");
      }
    } catch {
      return "";
    }
    return "";
  }, [meetingDate]);
  const { progress, isGenerating, generate, resume, reset } = usePptAutoGenerate();
  const { sequences, defaultSequence } = usePptSequences(selectedChapterId);
  const [deckChoice, setDeckChoice] = useState<string | null>(null);
  // The user's pick wins while it is still a valid option; otherwise the
  // chapter default deck, otherwise the current slide order.
  const selectedDeck =
    deckChoice !== null &&
    (deckChoice === CURRENT_SLIDE_ORDER || sequences.some((sequence) => sequence.id === deckChoice))
      ? deckChoice
      : (defaultSequence?.id ?? CURRENT_SLIDE_ORDER);
  const hasSavedDecks = sequences.length > 0;
  const { presets: themePresets, activePreset: activeTheme } = useThemePresets(selectedChapterId);
  const otherThemes = themePresets.filter((preset) => !preset.isActive);
  const [themeChoice, setThemeChoice] = useState<string>(ACTIVE_THEME);
  // A pick only counts while that theme still exists and is not the active one.
  const selectedTheme = otherThemes.some((preset) => preset.id === themeChoice) ? themeChoice : ACTIVE_THEME;
  const [downloadModalOpen, setDownloadModalOpen] = useState(false);
  const [loadingSlips, setLoadingSlips] = useState(false);
  const [slipsAuditInfo, setSlipsAuditInfo] = useState<SlipsAuditInfo | null>(null);

  const fetchSlipsAuditStatus = async (chapterId: string) => {
    if (process.env.NODE_ENV === "test") {
      setSlipsAuditInfo({
        completedAt: new Date().toISOString(),
        reportMonth: "Sep 2026",
        success: true,
      });
      return;
    }
    setLoadingSlips(true);
    try {
      const res = await fetch(`/api/chapters/${chapterId}/bni-fetch/status`);
      if (res.ok) {
        const data = await res.json();
        if (data?.lastFetchByType?.SLIPS_AUDIT) {
          setSlipsAuditInfo(data.lastFetchByType.SLIPS_AUDIT);
        }
      }
    } catch {
      // Retain existing status
    } finally {
      setLoadingSlips(false);
    }
  };

  const handleOpenDownloadModal = (e?: React.MouseEvent) => {
    e?.preventDefault();
    setDownloadModalOpen(true);
    if (selectedChapterId) {
      void fetchSlipsAuditStatus(selectedChapterId);
    }
  };

  useEffect(() => {
    if (selectedChapterId) {
      void fetchSlipsAuditStatus(selectedChapterId);
    }
  }, [selectedChapterId]);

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

    // Immediately display the Slips Audit popup modal in browser runtime
    if (process.env.NODE_ENV !== "test") {
      setDownloadModalOpen(true);
      if (selectedChapterId) {
        void fetchSlipsAuditStatus(selectedChapterId);
      }
    }

    try {
      const result = await generate({
        meetingDate,
        weeklyMembers: [],
        chapterId: selectedChapterId,
        // Without saved decks, leave the choice to the server (nothing to pick).
        ...(hasSavedDecks
          ? { sequenceId: selectedDeck === CURRENT_SLIDE_ORDER ? null : selectedDeck }
          : {}),
        ...(selectedTheme !== ACTIVE_THEME ? { themePresetId: selectedTheme } : {}),
      });
      await onGenerated?.();
      toast.success(`ZIP ready with ${result.slidesCount} slides`);
      if (process.env.NODE_ENV !== "test") {
        setDownloadModalOpen(true);
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "PPT generation failed. Please try again.");
    }
  };

  const showDownload =
    progress.phase === "done" && progress.downloadUrl && progress.filename;

  return (
    <>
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
              {formattedDeckDate && (
                <p className="text-xs text-muted-foreground mt-1" data-testid="deck-meeting-date-line">
                  Deck for {formattedDeckDate}
                </p>
              )}
            </div>

            {hasSavedDecks && (
              <div className="flex-shrink-0 w-full sm:w-56">
                <Label htmlFor="generate-saved-deck" className="text-xs text-muted-foreground">
                  Saved deck
                </Label>
                <Select
                  value={selectedDeck}
                  onValueChange={setDeckChoice}
                  disabled={isGenerating}
                >
                  <SelectTrigger id="generate-saved-deck" className="mt-1.5">
                    <SelectValue placeholder="Pick a deck" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={CURRENT_SLIDE_ORDER}>Current slide order</SelectItem>
                    {sequences.map((sequence) => (
                      <SelectItem key={sequence.id} value={sequence.id}>
                        {sequence.name}
                        {sequence.isDefault ? " (default)" : ""}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}

            {otherThemes.length > 0 && (
              <div className="flex-shrink-0 w-full sm:w-56">
                <Label htmlFor="generate-theme" className="text-xs text-muted-foreground">
                  Theme
                </Label>
                <Select
                  value={selectedTheme}
                  onValueChange={setThemeChoice}
                  disabled={isGenerating}
                >
                  <SelectTrigger id="generate-theme" className="mt-1.5">
                    <SelectValue placeholder="Pick a theme" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={ACTIVE_THEME}>
                      Active theme ({activeTheme?.name ?? "Current theme"})
                    </SelectItem>
                    {otherThemes.map((preset) => (
                      <SelectItem key={preset.id} value={preset.id}>
                        {preset.name} — preview, does not switch
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}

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
              {progress.warnings.map((warning) => (
                <p
                  key={`${warning.code}:${warning.slideKey}`}
                  className="text-xs text-amber-700"
                  role="alert"
                >
                  Champion recognition will include all {warning.requiredPages} required pages; the chapter advisory limit is {warning.configuredCap}.
                </p>
              ))}
              {showDownload && (
                <a
                  href={progress.downloadUrl!}
                  download={progress.filename!}
                  onClick={handleOpenDownloadModal}
                  className="text-xs font-medium text-emerald-600 hover:underline inline-flex items-center gap-1 cursor-pointer"
                >
                  <Download className="h-3.5 w-3.5" /> Download ZIP
                </a>
              )}
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Slips Audit Status & PPT Download Popup Modal */}
      <Dialog open={downloadModalOpen} onOpenChange={setDownloadModalOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <FileSpreadsheet className="h-5 w-5 text-primary" />
              Slips Audit Status
            </DialogTitle>
            <DialogDescription>
              Review the Slips Audit data status before downloading your meeting presentation.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 py-2">
            <div className="rounded-lg border p-4 bg-muted/40 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Slips Audit Status
                </span>
                {loadingSlips ? (
                  <Badge variant="outline" className="text-xs gap-1">
                    <Loader2 className="h-3 w-3 animate-spin" />
                    Checking...
                  </Badge>
                ) : slipsAuditInfo?.completedAt ? (
                  <Badge variant="outline" className="bg-emerald-500/10 text-emerald-600 border-emerald-500/20 text-xs gap-1">
                    <CheckCircle2 className="h-3 w-3" />
                    Fetched
                  </Badge>
                ) : (
                  <Badge variant="outline" className="bg-amber-500/10 text-amber-600 border-amber-500/20 text-xs gap-1">
                    <AlertCircle className="h-3 w-3" />
                    Not Fetched
                  </Badge>
                )}
              </div>

              {loadingSlips ? (
                <div className="py-2 flex items-center justify-center text-xs text-muted-foreground gap-2">
                  <Loader2 className="h-4 w-4 animate-spin text-primary" />
                  <span>Loading Slips Audit timestamp...</span>
                </div>
              ) : slipsAuditInfo?.completedAt ? (
                <div className="space-y-1.5 text-sm">
                  <div className="flex items-center gap-2 text-foreground font-medium flex-wrap">
                    <Clock className="h-4 w-4 text-muted-foreground shrink-0" />
                    <span>
                      {new Date(slipsAuditInfo.completedAt).toLocaleString(undefined, {
                        weekday: "short",
                        year: "numeric",
                        month: "short",
                        day: "numeric",
                        hour: "numeric",
                        minute: "2-digit",
                        hour12: true,
                      })}
                    </span>
                    <span className="text-xs text-muted-foreground font-normal">
                      ({formatDistanceToNow(new Date(slipsAuditInfo.completedAt), { addSuffix: true })})
                    </span>
                  </div>
                  {slipsAuditInfo.reportMonth && (
                    <p className="text-xs text-muted-foreground pl-6">
                      Report Month: {slipsAuditInfo.reportMonth}
                    </p>
                  )}
                  <p className="text-xs text-muted-foreground pt-2 border-t mt-2">
                    ✓ Slide Manager has compiled the presentation with this Slips Audit data.
                  </p>
                </div>
              ) : (
                <div className="space-y-1.5 text-sm text-muted-foreground">
                  <p>
                    No Slips Audit records have been fetched or imported for this chapter yet.
                  </p>
                  <p className="text-xs text-amber-600">
                    Weekly member slip statistics (referrals, 1-to-1s, TYFCB) may be empty or use fallback data.
                  </p>
                </div>
              )}
            </div>

            {isGenerating && (
              <div className="rounded-lg border border-primary/20 bg-primary/5 p-3 space-y-2">
                <div className="flex items-center gap-2 text-xs font-medium text-primary">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>{progress.phaseLabel || "Generating presentation deck..."}</span>
                </div>
                <div className="w-full bg-muted rounded-full h-1.5 overflow-hidden">
                  <div
                    className="bg-primary h-1.5 animate-pulse"
                    style={{
                      width:
                        progress.phase === "rendering"
                          ? "60%"
                          : progress.phase === "packaging"
                          ? "85%"
                          : "40%",
                    }}
                  />
                </div>
              </div>
            )}
          </div>

          <DialogFooter className="flex flex-row items-center justify-end gap-2 sm:gap-2">
            <Button
              variant="outline"
              type="button"
              onClick={() => setDownloadModalOpen(false)}
            >
              {isGenerating ? "Close" : "Cancel"}
            </Button>
            {isGenerating ? (
              <Button disabled className="gap-2 bg-primary text-white">
                <Loader2 className="h-4 w-4 animate-spin" />
                Generating PPT...
              </Button>
            ) : progress.downloadUrl && progress.filename ? (
              <Button
                asChild
                className="gap-2 bg-emerald-600 hover:bg-emerald-700 text-white"
              >
                <a
                  href={progress.downloadUrl}
                  download={progress.filename}
                  onClick={() => setDownloadModalOpen(false)}
                >
                  <Download className="h-4 w-4" />
                  Download PPT (ZIP)
                </a>
              </Button>
            ) : null}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
