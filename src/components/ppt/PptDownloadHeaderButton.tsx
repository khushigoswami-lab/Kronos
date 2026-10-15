"use client";

import { useState, useMemo, useEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import { Download, Loader2, Presentation, Clock, CheckCircle2, AlertCircle } from "lucide-react";
import { formatDistanceToNow } from "date-fns";
import { defaultMeetingDate } from "@/lib/ppt/default-meeting-date";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  DialogFooter,
} from "@/components/ui/dialog";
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
import { useSession } from "next-auth/react";
import { usePptAutoGenerate } from "@/hooks/usePptAutoGenerate";
import { PptGenerationProgress } from "./PptGenerationProgress";
import {
  PPT_DECK_TYPE_LABELS,
  PPT_DECK_TYPES,
  type PptDeckType,
} from "@/lib/ppt/deck-type";

/** Traffic Lights module pages — hide header Download PPT on these routes. */
const TRAFFIC_LIGHTS_MODULE_PATHS = [
  "/traffic-lights",
  "/scoring-system",
  "/evolution",
  "/members",
  "/settings",
] as const;

function isTrafficLightsModulePath(pathname: string): boolean {
  return TRAFFIC_LIGHTS_MODULE_PATHS.some(
    (path) => pathname === path || pathname.endsWith(path) || pathname.includes(`${path}/`)
  );
}

interface SlipsAuditInfo {
  completedAt: string | null;
  reportMonth?: string | null;
  success?: boolean;
}

export function PptDownloadHeaderButton() {
  const { data: session } = useSession();
  const pathname = usePathname();
  const { selectedChapter, selectedChapterId: chapterId } = useChapterContext();
  const [open, setOpen] = useState(false);
  const hideOnTrafficLightsPages = isTrafficLightsModulePath(pathname || "");

  const defaultDate = useMemo(
    () => defaultMeetingDate(new Date(), selectedChapter),
    [selectedChapter]
  );
  const [selectedMeetingDate, setSelectedMeetingDate] = useState<string | null>(null);
  const meetingDate = selectedMeetingDate ?? defaultDate;
  const [deckType, setDeckType] = useState<PptDeckType>("DEFAULT_MEETING_SEQUENCE");

  const { generate, resume, isGenerating, progress } = usePptAutoGenerate();
  const submittingRef = useRef(false);
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const visibleError = progress.error || downloadError;
  const [slipsAuditInfo, setSlipsAuditInfo] = useState<SlipsAuditInfo | null>(null);
  const [loadingSlips, setLoadingSlips] = useState(false);

  useEffect(() => {
    if (!open || !chapterId) return;
    let isMounted = true;
    setLoadingSlips(true);
    fetch(`/api/chapters/${chapterId}/bni-fetch/status`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (isMounted && data?.lastFetchByType?.SLIPS_AUDIT) {
          setSlipsAuditInfo(data.lastFetchByType.SLIPS_AUDIT);
        }
      })
      .catch(() => {})
      .finally(() => {
        if (isMounted) setLoadingSlips(false);
      });
    return () => {
      isMounted = false;
    };
  }, [open, chapterId]);

  // Permissions check:
  // Accessible only to President, VP, and LT when the chapter has the 'ppt' plan.
  // Showrunner retains editing access but does not automatically receive download permission
  // unless separately assigned (e.g. as President/VP/LT).
  const isAuthorized = useMemo(() => {
    if (!session?.user) return false;
    const planKeys = session.user.planKeys ?? [];
    if (!planKeys.includes("ppt")) return false;

    // Super admin can download
    if (session.user.role === "SUPER_ADMIN") return true;

    // Must be LT_MEMBER or have President, VP, or LT designations
    const designations = session.user.designations ?? [];
    const isPresident = designations.includes("president");
    const isVp = designations.includes("vice-president") || designations.includes("vp");
    const isLtMember = session.user.role === "LT_MEMBER";

    // If user's only designation is showrunner, exclude unless they have LT/President/VP
    const isOnlyShowrunner = designations.length === 1 && designations[0] === "showrunner";
    if (isOnlyShowrunner) return false;

    return isPresident || isVp || isLtMember;
  }, [session]);

  useEffect(() => {
    if (!isAuthorized || !chapterId) return;
    setDownloadError(null);
    void resume?.({ chapterId, meetingDate }).catch(() => {
      // Resume failures are already sanitized and rendered by the shared loader.
    });
  }, [chapterId, isAuthorized, meetingDate, resume]);

  if (!isAuthorized || !chapterId || hideOnTrafficLightsPages) {
    return null;
  }

  const handleDownload = async () => {
    if (!chapterId || isGenerating || submittingRef.current) return;
    submittingRef.current = true;
    setDownloadError(null);
    try {
      await generate({ meetingDate, chapterId, deckType });
    } catch {
      // The hook provides the public service reason. Never show arbitrary
      // exception text from an unexpected client failure.
      setDownloadError("Unable to generate the presentation. Please try again.");
    } finally {
      submittingRef.current = false;
    }
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button
          size="sm"
          variant="outline"
          className="gap-2 border-primary/30 text-foreground hover:bg-accent transition-colors"
          aria-label={progress.phase === "done" ? "Download PPT — Deck Ready" : "Download PPT"}
          title="Download Chapter Meeting PPT"
        >
          <Download className="h-4 w-4" />
          <span className="hidden sm:inline">Download PPT</span>
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-lg">
            <Presentation className="h-5 w-5 text-primary" />
            Download Meeting Presentation
          </DialogTitle>
          <DialogDescription>
            Generate and download the deck for this chapter meeting as a ZIP file of PowerPoint presentations.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-2">
          <div className="space-y-1.5">
            <Label className="text-xs font-semibold">
              Meeting Date
            </Label>
            <DatePicker
              value={meetingDate}
              onChange={(val) => setSelectedMeetingDate(val)}
              disabled={isGenerating}
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="ppt-deck-type" className="text-xs font-semibold">
              Presentation Type
            </Label>
            <Select
              value={deckType}
              onValueChange={(val) => setDeckType(val as PptDeckType)}
              disabled={isGenerating}
            >
              <SelectTrigger id="ppt-deck-type">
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

          {/* Slips Audit Status card */}
          <div className="rounded-lg border p-3 bg-muted/40 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Slips Audit Status
              </span>
              {loadingSlips ? (
                <Badge variant="outline" className="text-xs gap-1">
                  <Loader2 className="h-3 w-3 motion-safe:animate-spin" />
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
              <p className="text-xs text-muted-foreground">Checking Slips Audit fetch status...</p>
            ) : slipsAuditInfo?.completedAt ? (
              <div className="text-xs space-y-1">
                <div className="flex items-center gap-1.5 text-foreground font-medium flex-wrap">
                  <Clock className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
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
                  <span className="text-muted-foreground font-normal">
                    ({formatDistanceToNow(new Date(slipsAuditInfo.completedAt), { addSuffix: true })})
                  </span>
                </div>
                {slipsAuditInfo.reportMonth && (
                  <p className="text-muted-foreground">
                    Report Month: {slipsAuditInfo.reportMonth}
                  </p>
                )}
                <p className="text-muted-foreground pt-1 border-t text-[11px]">
                  ✓ Presentation will be compiled using this Slips Audit data.
                </p>
              </div>
            ) : (
              <p className="text-xs text-amber-600">
                No Slips Audit records found for this chapter yet. Member slip stats will use defaults.
              </p>
            )}
          </div>

          {(progress.phase !== "idle" || visibleError) && (
            <PptGenerationProgress
              progress={visibleError ? { ...progress, phase: "error", error: visibleError } : progress}
              onRetry={handleDownload}
              downloadLabel="Download ZIP"
            />
          )}
        </div>

        <DialogFooter className="flex justify-between sm:justify-between">
          <Button
            type="button"
            variant="ghost"
            onClick={() => setOpen(false)}
          >
            Close
          </Button>
          {!visibleError && <Button
            type="button"
            onClick={handleDownload}
            disabled={isGenerating || !meetingDate}
            className="gap-2"
          >
            {isGenerating ? (
              <Loader2 className="h-4 w-4 motion-safe:animate-spin" />
            ) : (
              <Download className="h-4 w-4" />
            )}
            Download Deck (ZIP)
          </Button>}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
