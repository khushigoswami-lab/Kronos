"use client";

import { useState } from "react";
import { useSession } from "next-auth/react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useChapterContext } from "@/contexts/ChapterContext";
import { formatCurrency } from "@/lib/utils";
import {
  isSelectableMeetingDay,
  selectableMeetingDays,
  type MeetingDayType,
} from "@/lib/validations/chapter";
import { Loader2, Building2, Globe, DollarSign, Clock, User, CalendarDays } from "lucide-react";
import { toast } from "sonner";

const MEETING_DAY_LABELS: Record<MeetingDayType, string> = {
  SUNDAY: "Sunday",
  MONDAY: "Monday",
  TUESDAY: "Tuesday",
  WEDNESDAY: "Wednesday",
  THURSDAY: "Thursday",
  FRIDAY: "Friday",
  SATURDAY: "Saturday",
};

export function ChapterInfoTab() {
  const { selectedChapter, setSelectedChapter, isLoading, isSuperAdmin } = useChapterContext();
  const { data: session } = useSession();
  const [isSavingMeetingDay, setIsSavingMeetingDay] = useState(false);
  const [taglineDraft, setTaglineDraft] = useState(selectedChapter?.tagline ?? "");
  const [isSavingTagline, setIsSavingTagline] = useState(false);

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-12">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (!selectedChapter) {
    return (
      <Card>
        <CardContent className="py-8">
          <p className="text-muted-foreground text-center">
            {isSuperAdmin
              ? "Please select a chapter to view its details"
              : "No chapter assigned"}
          </p>
        </CardContent>
      </Card>
    );
  }

  // Get the chapter admin (first CHAPTER_ADMIN user assigned to this chapter)
  const chapter = selectedChapter;
  const chapterAdmin = chapter.users?.find(u => u.role === "CHAPTER_ADMIN");
  const canEditMeetingDay =
    isSuperAdmin ||
    (session?.user?.role === "CHAPTER_ADMIN" &&
      session.user.chapterId === chapter.id);
  const selectedMeetingDay = isSelectableMeetingDay(chapter.meetingDay)
    ? chapter.meetingDay
    : undefined;

  async function updateMeetingDay(meetingDay: (typeof selectableMeetingDays)[number]) {
    setIsSavingMeetingDay(true);
    try {
      const response = await fetch(`/api/chapters/${chapter.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ meetingDay }),
      });
      if (!response.ok) {
        const body = await response.json().catch(() => ({}));
        throw new Error(body.error || "Failed to update meeting day");
      }
      const body = await response.json();
      setSelectedChapter({
        ...chapter,
        meetingDay: body.data?.meetingDay ?? meetingDay,
        updatedAt: body.data?.updatedAt ?? chapter.updatedAt,
      });
      toast.success("Meeting day updated");
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Failed to update meeting day",
      );
    } finally {
      setIsSavingMeetingDay(false);
    }
  }

  async function updateTagline() {
    const next = taglineDraft.trim() || null;
    setIsSavingTagline(true);
    try {
      const response = await fetch(`/api/chapters/${chapter.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tagline: next }),
      });
      if (!response.ok) {
        const body = await response.json().catch(() => ({}));
        throw new Error(body.error || "Failed to update tagline");
      }
      const body = await response.json();
      setSelectedChapter({
        ...chapter,
        tagline: body.data?.tagline ?? next,
        updatedAt: body.data?.updatedAt ?? chapter.updatedAt,
      });
      toast.success("Tagline updated");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed to update tagline");
    } finally {
      setIsSavingTagline(false);
    }
  }

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center gap-3">
          <div className="p-2 bg-status-info rounded-lg">
            <Building2 className="h-5 w-5 text-status-info-text" />
          </div>
          <div>
            <CardTitle>Chapter Information</CardTitle>
            <CardDescription>{selectedChapter.name}</CardDescription>
          </div>
        </div>
      </CardHeader>
      <CardContent className="space-y-6">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {/* Meeting Day */}
          <div className="flex items-start gap-3">
            <div className="p-2 bg-muted rounded-lg">
              <CalendarDays className="h-4 w-4 text-muted-foreground" />
            </div>
            <div className="min-w-0 space-y-2">
              <div>
                <p className="text-sm text-muted-foreground">Meeting Day</p>
                <p className="font-medium text-foreground">
                  {MEETING_DAY_LABELS[selectedChapter.meetingDay]}
                </p>
              </div>
              {canEditMeetingDay && (
                <div className="space-y-1">
                  <Label htmlFor="chapterMeetingDay" className="text-xs text-muted-foreground">
                    Change meeting day
                  </Label>
                  <Select
                    value={selectedMeetingDay}
                    onValueChange={(value) =>
                      updateMeetingDay(value as (typeof selectableMeetingDays)[number])
                    }
                    disabled={isSavingMeetingDay}
                  >
                    <SelectTrigger id="chapterMeetingDay" className="w-40">
                      <SelectValue placeholder="Choose day" />
                    </SelectTrigger>
                    <SelectContent>
                      {selectableMeetingDays.map((day) => (
                        <SelectItem key={day} value={day}>
                          {MEETING_DAY_LABELS[day]}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  {isSavingMeetingDay && (
                    <p className="text-xs text-muted-foreground">
                      Saving meeting day...
                    </p>
                  )}
                </div>
              )}
            </div>
          </div>

          {canEditMeetingDay && (
            <div className="sm:col-span-2 space-y-2">
              <Label htmlFor="chapterTagline" className="text-sm text-muted-foreground">
                Chapter tagline
              </Label>
              <div className="flex flex-col sm:flex-row gap-2">
                <Input
                  id="chapterTagline"
                  value={taglineDraft}
                  onChange={(e) => setTaglineDraft(e.target.value)}
                  maxLength={200}
                  placeholder="Shown on the welcome slide"
                  disabled={isSavingTagline}
                />
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => void updateTagline()}
                  disabled={isSavingTagline}
                >
                  {isSavingTagline ? "Saving…" : "Save tagline"}
                </Button>
              </div>
            </div>
          )}

          {/* Timezone */}
          <div className="flex items-center gap-3">
            <div className="p-2 bg-muted rounded-lg">
              <Clock className="h-4 w-4 text-muted-foreground" />
            </div>
            <div>
              <p className="text-sm text-muted-foreground">Timezone</p>
              <p className="font-medium text-foreground">{selectedChapter.timezone}</p>
            </div>
          </div>

          {/* Currency */}
          <div className="flex items-center gap-3">
            <div className="p-2 bg-muted rounded-lg">
              <Globe className="h-4 w-4 text-muted-foreground" />
            </div>
            <div>
              <p className="text-sm text-muted-foreground">Currency</p>
              <p className="font-medium text-foreground">{selectedChapter.currency}</p>
            </div>
          </div>

          {/* Membership Fee */}
          <div className="flex items-center gap-3">
            <div className="p-2 bg-muted rounded-lg">
              <DollarSign className="h-4 w-4 text-muted-foreground" />
            </div>
            <div>
              <p className="text-sm text-muted-foreground">Membership Fee</p>
              <p className="font-medium text-foreground">
                {formatCurrency(
                  Number(selectedChapter.membershipFee),
                  selectedChapter.currency
                )}
              </p>
            </div>
          </div>

          {/* Chapter Admin */}
          <div className="flex items-center gap-3">
            <div className="p-2 bg-muted rounded-lg">
              <User className="h-4 w-4 text-muted-foreground" />
            </div>
            <div className="min-w-0">
              <p className="text-sm text-muted-foreground">Chapter Admin</p>
              {chapterAdmin ? (
                <div>
                  <p className="font-medium text-foreground truncate">
                    {chapterAdmin.firstName} {chapterAdmin.lastName}
                  </p>
                  <p className="text-xs text-muted-foreground truncate">
                    {chapterAdmin.email}
                  </p>
                </div>
              ) : (
                <p className="font-medium text-muted-foreground">-</p>
              )}
            </div>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
