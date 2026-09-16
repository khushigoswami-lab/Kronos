"use client";

import { useEffect, useMemo, useState } from "react";
import { useChapterContext } from "@/contexts/ChapterContext";
import { useChapter } from "@/hooks/useChapters";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { CalendarClock, Loader2, Save } from "lucide-react";
import { toast } from "sonner";
import {
  useChapterScheduling,
  useUpdateChapterScheduling,
} from "@/hooks/useChapterScheduling";

const DEFAULT_DAY_OFFSET = -1;
const DEFAULT_TIME_OF_DAY = "21:30";

const DAY_OFFSET_OPTIONS: { value: number; label: string }[] = [
  { value: 0, label: "Same day as meeting" },
  { value: -1, label: "1 day before meeting" },
  { value: -2, label: "2 days before meeting" },
  { value: -3, label: "3 days before meeting" },
  { value: -4, label: "4 days before meeting" },
  { value: -5, label: "5 days before meeting" },
  { value: -6, label: "6 days before meeting" },
  { value: -7, label: "7 days before meeting" },
];

// 30-minute increments across 24 hours = 48 options.
const TIME_OF_DAY_OPTIONS: string[] = Array.from({ length: 48 }, (_, i) => {
  const h = Math.floor(i / 2);
  const m = i % 2 === 0 ? "00" : "30";
  return `${String(h).padStart(2, "0")}:${m}`;
});

// MeetingDay enum from the Chapter type — index 0..6 = Sun..Sat.
const MEETING_DAY_INDEX: Record<string, number> = {
  SUNDAY: 0,
  MONDAY: 1,
  TUESDAY: 2,
  WEDNESDAY: 3,
  THURSDAY: 4,
  FRIDAY: 5,
  SATURDAY: 6,
};

const MEETING_DAY_LABEL: Record<string, string> = {
  SUNDAY: "Sunday",
  MONDAY: "Monday",
  TUESDAY: "Tuesday",
  WEDNESDAY: "Wednesday",
  THURSDAY: "Thursday",
  FRIDAY: "Friday",
  SATURDAY: "Saturday",
};

/**
 * Compute the next cutoff Date in the chapter's timezone.
 *
 * Strategy: walk forward week-by-week from today, find the next meeting-day
 * occurrence whose cutoff datetime is still in the future. Day-arithmetic is
 * done on the user's local clock; we render the resulting wall-clock string
 * with Intl in the chapter timezone so the displayed value is what the
 * chapter admin will recognise.
 */
function computeNextCutoff(
  meetingDayName: string,
  dayOffset: number,
  timeOfDay: string,
  timezone: string,
): { dateLabel: string; tzAbbr: string } | null {
  const meetingDayIdx = MEETING_DAY_INDEX[meetingDayName];
  if (meetingDayIdx === undefined) return null;
  const [hStr, mStr] = timeOfDay.split(":");
  const hour = Number(hStr);
  const minute = Number(mStr);
  if (!Number.isFinite(hour) || !Number.isFinite(minute)) return null;

  const now = new Date();

  // Find the nearest upcoming meeting day (or today if today is meeting day).
  for (let weeksAhead = 0; weeksAhead < 3; weeksAhead++) {
    const today = new Date(now);
    today.setHours(0, 0, 0, 0);
    const dow = today.getDay();
    let daysUntilMeeting = (meetingDayIdx - dow + 7) % 7;
    daysUntilMeeting += weeksAhead * 7;
    const meetingDate = new Date(today);
    meetingDate.setDate(meetingDate.getDate() + daysUntilMeeting);

    // Apply the cutoff offset relative to the meeting day.
    const cutoff = new Date(meetingDate);
    cutoff.setDate(cutoff.getDate() + dayOffset);
    cutoff.setHours(hour, minute, 0, 0);

    if (cutoff.getTime() > now.getTime()) {
      const dateLabel = new Intl.DateTimeFormat("en-GB", {
        weekday: "long",
        day: "numeric",
        month: "long",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
        hour12: false,
        timeZone: timezone,
      }).format(cutoff);

      // Pull the timezone abbreviation (e.g. "IST", "GMT+5:30") separately so
      // we can append it to the formatted string in a controlled way.
      const tzParts = new Intl.DateTimeFormat("en-US", {
        timeZone: timezone,
        timeZoneName: "short",
      }).formatToParts(cutoff);
      const tzAbbr =
        tzParts.find((p) => p.type === "timeZoneName")?.value ?? timezone;

      return { dateLabel, tzAbbr };
    }
  }
  return null;
}

export function SchedulingTab() {
  const { selectedChapterId } = useChapterContext();
  const {
    data: scheduling,
    isLoading: schedulingLoading,
  } = useChapterScheduling(selectedChapterId);
  const { data: chapterResponse, isLoading: chapterLoading } = useChapter(
    selectedChapterId ?? "",
  );
  const updateScheduling = useUpdateChapterScheduling();

  const [dayOffset, setDayOffset] = useState<number>(DEFAULT_DAY_OFFSET);
  const [timeOfDay, setTimeOfDay] = useState<string>(DEFAULT_TIME_OF_DAY);

  // Sync local state when the query resolves or chapter changes.
  useEffect(() => {
    if (scheduling && typeof scheduling.slipCutoffDayOffset === "number") {
      setDayOffset(scheduling.slipCutoffDayOffset);
    } else {
      setDayOffset(DEFAULT_DAY_OFFSET);
    }
    if (scheduling && typeof scheduling.slipCutoffTimeOfDay === "string") {
      setTimeOfDay(scheduling.slipCutoffTimeOfDay);
    } else {
      setTimeOfDay(DEFAULT_TIME_OF_DAY);
    }
  }, [scheduling, selectedChapterId]);

  const chapter = chapterResponse?.data;
  const meetingDayName = chapter?.meetingDay;
  const timezone = chapter?.timezone;

  const preview = useMemo(() => {
    if (!meetingDayName || !timezone) return null;
    return computeNextCutoff(meetingDayName, dayOffset, timeOfDay, timezone);
  }, [meetingDayName, dayOffset, timeOfDay, timezone]);

  const handleSave = async () => {
    if (!selectedChapterId) return;
    try {
      await updateScheduling.mutateAsync({
        chapterId: selectedChapterId,
        data: {
          slipCutoffDayOffset: dayOffset,
          slipCutoffTimeOfDay: timeOfDay,
        },
      });
      toast.success("Scheduling saved");
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Failed to save scheduling",
      );
    }
  };

  if (!selectedChapterId) {
    return (
      <Card>
        <CardContent className="py-8">
          <div className="text-center text-muted-foreground">
            Please select a chapter to configure scheduling.
          </div>
        </CardContent>
      </Card>
    );
  }

  const isLoading = schedulingLoading || chapterLoading;

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded-xl bg-primary/10 text-primary border border-primary/20 shrink-0">
            <CalendarClock className="h-5 w-5" />
          </div>
          <div>
            <CardTitle>Slip Audit Cutoff Scheduling</CardTitle>
            <CardDescription>
              Configure the weekly data cutoff deadline before chapter meetings
            </CardDescription>
          </div>
        </div>
      </CardHeader>
      <CardContent>
        {isLoading ? (
          <div className="space-y-3">
            <div className="h-9 w-full max-w-sm animate-pulse rounded-md bg-muted" />
            <div className="h-9 w-full max-w-sm animate-pulse rounded-md bg-muted" />
            <div className="h-4 w-2/3 max-w-md animate-pulse rounded-md bg-muted" />
          </div>
        ) : (
          <div className="space-y-5 max-w-md">
            <div className="space-y-2">
              <Label htmlFor="dayOffset">Cutoff day</Label>
              <Select
                value={String(dayOffset)}
                onValueChange={(v) => setDayOffset(Number(v))}
              >
                <SelectTrigger id="dayOffset">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {DAY_OFFSET_OPTIONS.map((opt) => (
                    <SelectItem key={opt.value} value={String(opt.value)}>
                      {opt.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <Label htmlFor="timeOfDay">Cutoff time</Label>
              <Select
                value={timeOfDay}
                onValueChange={(v) => setTimeOfDay(v)}
              >
                <SelectTrigger id="timeOfDay">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {TIME_OF_DAY_OPTIONS.map((t) => (
                    <SelectItem key={t} value={t}>
                      {t}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {meetingDayName && timezone ? (
              <div className="rounded-md border bg-muted/30 p-3 text-sm space-y-1">
                <div className="text-muted-foreground">
                  Meeting day:{" "}
                  <span className="font-medium text-foreground">
                    {MEETING_DAY_LABEL[meetingDayName] ?? meetingDayName}
                  </span>
                  <span className="mx-2 opacity-50">·</span>
                  Timezone:{" "}
                  <span className="font-medium text-foreground">
                    {timezone}
                  </span>
                </div>
                {preview ? (
                  <div className="text-foreground">
                    Next cutoff:{" "}
                    <span className="font-semibold">
                      {preview.dateLabel} {preview.tzAbbr}
                    </span>
                  </div>
                ) : (
                  <div className="text-muted-foreground">
                    Next cutoff: unable to compute preview.
                  </div>
                )}
              </div>
            ) : null}

            <p className="text-xs text-muted-foreground leading-relaxed">
              After cutoff, only Slip Audit reports are pulled until the next
              meeting ends. PPT decks for this meeting use data ingested before
              cutoff.
            </p>

            <div className="flex justify-end pt-4 mt-6 border-t border-border">
              <Button
                onClick={handleSave}
                disabled={updateScheduling.isPending}
                className="gap-2 cursor-pointer"
              >
                {updateScheduling.isPending ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Save className="h-4 w-4" />
                )}
                Save Scheduling
              </Button>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
