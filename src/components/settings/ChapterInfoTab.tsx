"use client";

import { useState, useEffect } from "react";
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
import {
  meetingDays,
  type MeetingDayType,
} from "@/lib/validations/chapter";
import { Loader2, Building2, Globe, Banknote, Clock, User, CalendarDays, Save, Lock } from "lucide-react";
import { toast } from "sonner";
import { formatCurrency } from "@/lib/utils";
import { ProfileOtpCard } from "@/components/settings/ProfileOtpCard";

const MEETING_DAY_LABELS: Record<MeetingDayType, string> = {
  SUNDAY: "Sunday",
  MONDAY: "Monday",
  TUESDAY: "Tuesday",
  WEDNESDAY: "Wednesday",
  THURSDAY: "Thursday",
  FRIDAY: "Friday",
  SATURDAY: "Saturday",
};

const COMMON_TIMEZONES = [
  "Asia/Kolkata",
  "UTC",
  "America/New_York",
  "America/Chicago",
  "America/Los_Angeles",
  "Europe/London",
  "Asia/Dubai",
  "Asia/Singapore",
  "Australia/Sydney",
];

export function ChapterInfoTab() {
  const { selectedChapter, setSelectedChapter, isLoading, isSuperAdmin } = useChapterContext();
  const { data: session } = useSession();

  const [name, setName] = useState("");
  const [meetingDay, setMeetingDay] = useState<MeetingDayType>("WEDNESDAY");
  const [tagline, setTagline] = useState("");
  const [timezone, setTimezone] = useState("Asia/Kolkata");
  const [publicPin, setPublicPin] = useState("");
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (selectedChapter) {
      setName(selectedChapter.name ?? "");
      setMeetingDay(
        meetingDays.includes(selectedChapter.meetingDay as MeetingDayType)
          ? (selectedChapter.meetingDay as MeetingDayType)
          : "WEDNESDAY"
      );
      setTagline(selectedChapter.tagline ?? "");
      setTimezone(selectedChapter.timezone ?? "Asia/Kolkata");
      setPublicPin(
        (selectedChapter.settings && typeof selectedChapter.settings === 'object' && 'publicPin' in selectedChapter.settings)
          ? String((selectedChapter.settings as Record<string, any>).publicPin || "")
          : ""
      );
    }
  }, [selectedChapter]);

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

  const chapter = selectedChapter;
  const chapterAdmin = chapter.users?.find((u) => u.role === "CHAPTER_ADMIN");
  const canEdit =
    isSuperAdmin ||
    (session?.user?.role === "CHAPTER_ADMIN" &&
      session.user.chapterId === chapter.id);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!canEdit) return;

    setIsSaving(true);
    try {
      const payload: Record<string, unknown> = {
        name: name.trim() || chapter.name,
        meetingDay,
        tagline: tagline.trim() || null,
        timezone,
        publicPin: publicPin.trim() || null,
      };

      const response = await fetch(`/api/chapters/${chapter.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      if (!response.ok) {
        const body = await response.json().catch(() => ({}));
        throw new Error(body.error || "Failed to update chapter details");
      }

      const body = await response.json();
      setSelectedChapter({
        ...chapter,
        name: body.data?.name ?? name,
        meetingDay: body.data?.meetingDay ?? meetingDay,
        tagline: body.data?.tagline ?? tagline,
        timezone: body.data?.timezone ?? timezone,
        settings: body.data?.settings ?? chapter.settings,
        updatedAt: body.data?.updatedAt ?? chapter.updatedAt,
      });

      toast.success("Chapter details updated. A confirmation email was sent.");
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Failed to update chapter details"
      );
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <>
    <Card>
      <CardHeader>
        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded-xl bg-primary/10 text-primary border border-primary/20 shrink-0">
            <Building2 className="h-5 w-5" />
          </div>
          <div>
            <CardTitle>Chapter Information</CardTitle>
            <CardDescription>Manage core chapter identity, meeting schedule, and security PIN</CardDescription>
          </div>
        </div>
      </CardHeader>
      <CardContent>
        <form onSubmit={handleSave} className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {/* Chapter Name */}
            <div className="space-y-2">
              <Label htmlFor="chapterName" className="text-sm font-medium flex items-center gap-1.5">
                <Building2 className="h-4 w-4 text-muted-foreground" />
                Chapter Name
              </Label>
              <Input
                id="chapterName"
                value={name}
                onChange={(e) => setName(e.target.value)}
                disabled={!canEdit || isSaving}
                placeholder="e.g. Kronos"
                required
              />
            </div>

            {/* Meeting Day */}
            <div className="space-y-2">
              <Label htmlFor="meetingDay" className="text-sm font-medium flex items-center gap-1.5">
                <CalendarDays className="h-4 w-4 text-muted-foreground" />
                Meeting Day
              </Label>
              <Select
                value={meetingDay}
                onValueChange={(val) => setMeetingDay(val as MeetingDayType)}
                disabled={!canEdit || isSaving}
              >
                <SelectTrigger id="meetingDay">
                  <SelectValue placeholder="Choose day" />
                </SelectTrigger>
                <SelectContent>
                  {meetingDays.map((day) => (
                    <SelectItem key={day} value={day}>
                      {MEETING_DAY_LABELS[day]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {canEdit && (
                <p className="text-xs text-muted-foreground">
                  Saving sends an email confirmation of Meeting Day and other chapter changes.
                </p>
              )}
            </div>

            {/* Timezone */}
            <div className="space-y-2">
              <Label htmlFor="timezone" className="text-sm font-medium flex items-center gap-1.5">
                <Clock className="h-4 w-4 text-muted-foreground" />
                Timezone
              </Label>
              <Select
                value={timezone}
                onValueChange={(val) => setTimezone(val)}
                disabled={!canEdit || isSaving}
              >
                <SelectTrigger id="timezone">
                  <SelectValue placeholder="Choose timezone" />
                </SelectTrigger>
                <SelectContent>
                  {COMMON_TIMEZONES.map((tz) => (
                    <SelectItem key={tz} value={tz}>
                      {tz}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {/* Currency (Fixed Display Only) */}
            <div className="space-y-2">
              <Label className="text-sm font-medium flex items-center gap-1.5 text-muted-foreground">
                <Globe className="h-4 w-4" />
                Currency
              </Label>
              <div className="p-2.5 rounded-lg border border-border bg-muted/30 text-sm font-medium text-foreground">
                {selectedChapter.currency === "INR"
                  ? "INR (₹)"
                  : selectedChapter.currency === "USD"
                    ? "USD ($)"
                    : selectedChapter.currency === "GBP"
                      ? "GBP (£)"
                      : selectedChapter.currency === "EUR"
                        ? "EUR (€)"
                        : selectedChapter.currency}
              </div>
            </div>

            {/* Membership Fee (Fixed Display Only) — symbol follows chapter.currency */}
            <div className="space-y-2">
              <Label className="text-sm font-medium flex items-center gap-1.5 text-muted-foreground">
                <Banknote className="h-4 w-4" />
                Membership Fee
              </Label>
              <div className="p-2.5 rounded-lg border border-border bg-muted/30 text-sm font-medium text-foreground">
                {formatCurrency(
                  Number(selectedChapter.membershipFee),
                  selectedChapter.currency || "INR",
                )}
              </div>
            </div>

            {/* Chapter Admin Info (Display Only) */}
            <div className="space-y-2">
              <Label className="text-sm font-medium flex items-center gap-1.5 text-muted-foreground">
                <User className="h-4 w-4" />
                Chapter Admin Account
              </Label>
              <div className="p-2.5 rounded-lg border border-border bg-muted/30 text-xs">
                <p className="font-semibold text-foreground truncate">
                  {chapterAdmin ? `${chapterAdmin.firstName} ${chapterAdmin.lastName}` : "Assigned Admin"}
                </p>
                <p className="text-muted-foreground truncate">{chapterAdmin?.email || "admin@bni"}</p>
              </div>
            </div>

            {/* Chapter Tagline */}
            <div className="sm:col-span-2 lg:col-span-2 space-y-2">
              <Label htmlFor="tagline" className="text-sm font-medium">
                Chapter Tagline (Shown on Welcome Slide)
              </Label>
              <Input
                id="tagline"
                value={tagline}
                onChange={(e) => setTagline(e.target.value)}
                maxLength={200}
                placeholder="e.g. Growing Businesses, Building Leaders"
                disabled={!canEdit || isSaving}
              />
            </div>

            {/* Public Page PIN */}
            <div className="space-y-2">
              <Label htmlFor="publicPin" className="text-sm font-medium flex items-center gap-1.5">
                <Lock className="h-4 w-4 text-muted-foreground" />
                Public Page PIN
              </Label>
              <Input
                id="publicPin"
                value={publicPin}
                onChange={(e) => setPublicPin(e.target.value)}
                placeholder="Leave blank for no PIN"
                disabled={!canEdit || isSaving}
                maxLength={20}
              />
              <p className="text-xs text-muted-foreground">
                Requires members to enter this PIN to view the public scoreboard.
              </p>
            </div>
          </div>

          {canEdit && (
            <div className="flex justify-end pt-4 border-t border-border">
              <Button type="submit" disabled={isSaving} className="gap-2">
                {isSaving ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Save className="h-4 w-4" />
                )}
                Save Chapter Details
              </Button>
            </div>
          )}
        </form>
      </CardContent>
    </Card>
    <ProfileOtpCard />
    </>
  );
}
