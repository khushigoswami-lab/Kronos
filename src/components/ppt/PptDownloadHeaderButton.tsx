"use client";

import { useState, useMemo } from "react";
import { Download, Loader2, Presentation } from "lucide-react";
import { nextWednesday } from "date-fns";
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
import {
  PPT_DECK_TYPE_LABELS,
  PPT_DECK_TYPES,
  type PptDeckType,
} from "@/lib/ppt/deck-type";

function toIsoDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function PptDownloadHeaderButton() {
  const { data: session } = useSession();
  const { selectedChapterId: chapterId } = useChapterContext();
  const [open, setOpen] = useState(false);

  const defaultDate = useMemo(() => toIsoDate(nextWednesday(new Date())), []);
  const [meetingDate, setMeetingDate] = useState(defaultDate);
  const [deckType, setDeckType] = useState<PptDeckType>("DEFAULT_MEETING_SEQUENCE");

  const { generate, isGenerating, progress } = usePptAutoGenerate();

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

  if (!isAuthorized || !chapterId) {
    return null;
  }

  const handleDownload = async () => {
    const result = await generate({ meetingDate, deckType });
    if (result) {
      setOpen(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button
          size="sm"
          variant="outline"
          className="gap-2 border-primary/30 text-primary hover:bg-primary/10 transition-colors"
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
            Generate and download the PowerPoint (.pptx) deck for this chapter meeting.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-2">
          <div className="space-y-1.5">
            <Label className="text-xs font-semibold">
              Meeting Date
            </Label>
            <DatePicker
              value={meetingDate}
              onChange={(val) => setMeetingDate(val)}
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="ppt-deck-type" className="text-xs font-semibold">
              Presentation Type
            </Label>
            <Select
              value={deckType}
              onValueChange={(val) => setDeckType(val as PptDeckType)}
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

          {isGenerating && (
            <div className="rounded-lg border border-primary/20 bg-primary/5 p-3 space-y-2">
              <div className="flex items-center gap-2 text-xs font-medium text-primary">
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>{progress.phaseLabel || "Generating PPT..."}</span>
              </div>
              <div className="w-full bg-muted rounded-full h-1.5 overflow-hidden">
                <div
                  className="bg-primary h-1.5 transition-all duration-300"
                  style={{
                    width: progress.expectedBytes
                      ? `${Math.min(100, Math.round((progress.receivedBytes / progress.expectedBytes) * 100))}%`
                      : "40%",
                  }}
                />
              </div>
            </div>
          )}
        </div>

        <DialogFooter className="flex justify-between sm:justify-between">
          <Button
            type="button"
            variant="ghost"
            onClick={() => setOpen(false)}
            disabled={isGenerating}
          >
            Cancel
          </Button>
          <Button
            type="button"
            onClick={handleDownload}
            disabled={isGenerating || !meetingDate}
            className="gap-2"
          >
            {isGenerating ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Download className="h-4 w-4" />
            )}
            Download .pptx
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
