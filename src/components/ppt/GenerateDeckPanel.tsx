"use client";

import { useEffect, useMemo, useState } from "react";
import { nextWednesday } from "date-fns";
import { Download, Loader2, Zap } from "lucide-react";
import { toast } from "sonner";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import { DatePicker } from "@/components/ui/date-picker";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useChapterContext } from "@/contexts/ChapterContext";
import { usePptAutoGenerate } from "@/hooks/usePptAutoGenerate";
import { useSession } from "next-auth/react";
import {
  PPT_DECK_TYPE_LABELS,
  PPT_DECK_TYPES,
  type PptDeckType,
} from "@/lib/ppt/deck-type";

// ── Helpers ──────────────────────────────────────────────────────

function toIsoDate(d: Date): string {
  // YYYY-MM-DD in local timezone (matches the format DatePicker emits).
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function formatElapsed(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/**
 * Build the human-readable status line shown under the Generate button while
 * a deck is rendering. Mirrors the formatting from
 * src/app/(dashboard)/ppt-builder/page.tsx:309-336 — phase + elapsed +
 * received/expected MB + percent + ETA.
 */
function buildStatusLine(progress: {
  phase: string;
  phaseLabel: string;
  receivedBytes: number;
  expectedBytes: number;
  elapsedMs: number;
  downloadElapsedMs: number;
}): string {
  const phase = progress.phaseLabel || "Working";
  const elapsed = formatElapsed(progress.elapsedMs);
  if (progress.receivedBytes === 0) return `${phase} · ${elapsed}`;

  const mb = (progress.receivedBytes / (1024 * 1024)).toFixed(1);
  if (!progress.expectedBytes || progress.expectedBytes <= progress.receivedBytes) {
    return `${phase} · ${elapsed} · ${mb} MB received`;
  }

  const totalMb = (progress.expectedBytes / (1024 * 1024)).toFixed(1);
  const pct = Math.max(
    1,
    Math.min(99, Math.floor((progress.receivedBytes / progress.expectedBytes) * 100)),
  );

  // ETA from download-only rate. We need a few seconds of data + some bytes
  // to stabilize, so suppress the ETA fragment until we've seen meaningful
  // progress on the wire.
  let etaFragment = "";
  if (progress.downloadElapsedMs > 1500 && progress.receivedBytes > 512 * 1024) {
    const bytesPerMs = progress.receivedBytes / progress.downloadElapsedMs;
    const remainingMs = Math.max(
      0,
      (progress.expectedBytes - progress.receivedBytes) / bytesPerMs,
    );
    etaFragment = ` · ~${formatElapsed(remainingMs)} left`;
  }
  return `${phase} · ${elapsed} · ${mb} / ${totalMb} MB (${pct}%)${etaFragment}`;
}

// ── Component ────────────────────────────────────────────────────

/**
 * GenerateDeckPanel
 *
 * Top strip on /slide-manager that drives the PPT auto-generate flow. The
 * panel was lifted from the working /ppt-builder implementation as part of
 * R13 lifecycle consolidation — /ppt-builder shows a deprecation banner
 * but the underlying generate pipeline is unchanged.
 *
 * UX (per plan):
 *   ┌─────────────┬────────────────┬─────────────────────────────┐
 *   │ Meeting date │ Auto Generate │ Rendering · 0:12 · …%       │
 *   │ (defaults to │     PPT       │   ↓ Download PPT (fallback) │
 *   │ next Wed)    │               │                              │
 *   └─────────────┴────────────────┴─────────────────────────────┘
 */
interface GenerateDeckPanelProps {
  /** Lock generation to a specific meeting date (YYYY-MM-DD). */
  meetingDate?: string;
  /** Called after a deck is generated successfully. */
  onGenerated?: () => void | Promise<void>;
}

export function GenerateDeckPanel({
  meetingDate: lockedMeetingDate,
  onGenerated,
}: GenerateDeckPanelProps = {}) {
  // Default the date picker to next Wednesday — the Kronos chapter meeting
  // day. Using date-fns `nextWednesday` keeps the math correct across the
  // year boundary and DST shifts.
  const defaultIso = useMemo(() => toIsoDate(nextWednesday(new Date())), []);
  const [selectedMeetingDate, setSelectedMeetingDate] = useState<string>(defaultIso);
  const { selectedChapterId } = useChapterContext();
  const [deckType, setDeckType] = useState<PptDeckType>("DEFAULT_MEETING_SEQUENCE");
  const [sequenceId, setSequenceId] = useState<string>("none");
  const meetingDate = lockedMeetingDate ?? selectedMeetingDate;
  const isDateLocked = Boolean(lockedMeetingDate);
  const { data: session } = useSession();

  const { progress, isGenerating, generate } = usePptAutoGenerate();

  // Seating-order status: the GET side of /api/ppt/auto-generate already
  // computes whether a published/draft seating order was found and used to
  // order members (see loadPublishedSeatingMembers) — this was previously
  // invisible in the UI, so members whose seating placement silently fell
  // back to alphabetical (e.g. a name-mismatch during CSV import) had no way
  // to notice before generating the deck. `null` = still loading or the
  // check failed; failure is treated as "say nothing" rather than showing a
  // possibly-wrong status.
  const [seatingOrderApplied, setSeatingOrderApplied] = useState<boolean | null>(null);
  const [sequences, setSequences] = useState<Array<{ id: string; name: string }>>([]);

  useEffect(() => {
    const chapterId = session?.user?.chapterId;
    if (!chapterId) return;
    let cancelled = false;
    fetch(`/api/chapters/${chapterId}/ppt-setup`)
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error(`HTTP ${res.status}`))))
      .then((data: { preferredDeckType?: PptDeckType }) => {
        if (!cancelled && data.preferredDeckType) {
          setDeckType(data.preferredDeckType);
        }
      })
      .catch(() => {
        /* keep the default type */
      });
    return () => {
      cancelled = true;
    };
  }, [session?.user?.chapterId]);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/ppt/auto-generate")
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error(`HTTP ${res.status}`))))
      .then((data: { seatingOrder?: boolean }) => {
        if (!cancelled) setSeatingOrderApplied(data.seatingOrder ?? null);
      })
      .catch(() => {
        if (!cancelled) setSeatingOrderApplied(null);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!selectedChapterId) return;
    let cancelled = false;
    fetch(`/api/chapters/${selectedChapterId}/ppt-sequences`)
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error(`HTTP ${res.status}`))))
      .then((body: { data?: Array<{ id: string; name: string }> }) => {
        if (!cancelled) setSequences(body.data ?? []);
      })
      .catch(() => {
        if (!cancelled) setSequences([]);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedChapterId]);

  const handleGenerate = async () => {
    if (!meetingDate) {
      toast.error("Pick a meeting date first");
      return;
    }
    try {
      const result = await generate({
        meetingDate,
        weeklyMembers: [],
        deckType,
        sequenceId: sequenceId === "none" ? undefined : sequenceId,
      });
      await onGenerated?.();
      toast.success(`PPT generated with ${result.slidesGenerated} slides!`);
    } catch (err) {
      toast.error(
        "Error: " + (err instanceof Error ? err.message : "Generation failed"),
      );
    }
  };

  const statusLine = isGenerating ? buildStatusLine(progress) : "";
  const showFallbackLink =
    progress.phase === "done" && progress.blobUrl && progress.filename;

  return (
    <Card>
      <CardContent className="pt-4 pb-4">
        {seatingOrderApplied !== null && (
          <div className="mb-3" data-testid="seating-order-status">
            {seatingOrderApplied ? (
              <Badge variant="green">Seating order applied</Badge>
            ) : (
              <Badge variant="orange">
                No seating order — using alphabetical order.{" "}
                <a href="/seating" className="underline">
                  Set up seating
                </a>
              </Badge>
            )}
          </div>
        )}

        <div className="flex flex-col sm:flex-row sm:items-end gap-3">
          <div className="flex-shrink-0 w-full sm:w-48">
            <Label htmlFor="generate-meeting-date" className="text-xs text-muted-foreground">
              Meeting date
            </Label>
            <DatePicker
              value={meetingDate}
              onChange={setSelectedMeetingDate}
              placeholder="Pick a date"
              disabled={isGenerating || isDateLocked}
              className="mt-1.5"
            />
          </div>

          <div className="flex-shrink-0 w-full sm:w-64">
            <Label htmlFor="generate-ppt-type" className="text-xs text-muted-foreground">
              PPT type
            </Label>
            <Select
              value={deckType}
              onValueChange={(value) => setDeckType(value as PptDeckType)}
              disabled={isGenerating}
            >
              <SelectTrigger id="generate-ppt-type" className="mt-1.5">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {PPT_DECK_TYPES.map((type) => (
                  <SelectItem key={type} value={type}>
                    {PPT_DECK_TYPE_LABELS[type]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {sequences.length > 0 && (
            <div className="flex-shrink-0 w-full sm:w-56">
              <Label htmlFor="generate-sequence" className="text-xs text-muted-foreground">
                Sequence
              </Label>
              <Select
                value={sequenceId}
                onValueChange={setSequenceId}
                disabled={isGenerating}
              >
                <SelectTrigger id="generate-sequence" className="mt-1.5">
                  <SelectValue placeholder="Deck type order" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">Deck type order</SelectItem>
                  {sequences.map((seq) => (
                    <SelectItem key={seq.id} value={seq.id}>
                      {seq.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}

          <Button
            type="button"
            onClick={handleGenerate}
            disabled={isGenerating || !meetingDate}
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
            {statusLine && (
              <p
                className="text-xs text-muted-foreground tabular-nums truncate"
                role="status"
                aria-live="polite"
                data-testid="generate-status-line"
              >
                {statusLine}
              </p>
            )}
            {progress.phase === "error" && progress.error && (
              <p className="text-xs text-red-600" role="alert">
                {progress.error}
              </p>
            )}
            {showFallbackLink && progress.blobUrl && progress.filename && (
              <a
                href={progress.blobUrl}
                download={progress.filename}
                className="text-xs font-medium text-emerald-600 hover:underline inline-flex items-center gap-1"
              >
                <Download className="h-3.5 w-3.5" /> Download PPT
              </a>
            )}
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
