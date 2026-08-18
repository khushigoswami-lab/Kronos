"use client";

import { useState } from "react";
import { useChapterContext } from "@/contexts/ChapterContext";
import {
  AlertCircle,
  Loader2,
  CheckCircle2,
  Handshake,
  TrendingUp,
  UserPlus,
  DollarSign,
  Users,
  ClipboardCheck,
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { DatePicker } from "@/components/ui/date-picker";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import {
  useCompleteMeeting,
  usePostMeetingReport,
} from "@/hooks/usePostMeetingReport";

function todayIso(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export default function PostMeetingPage() {
  const { selectedChapterId: chapterId } = useChapterContext();
  const [meetingDate, setMeetingDate] = useState(todayIso());

  const { data, isLoading, isError } = usePostMeetingReport(
    chapterId ?? null,
    meetingDate,
  );
  const completeMeeting = useCompleteMeeting(chapterId ?? "");

  const handleMarkComplete = async () => {
    if (!chapterId) return;
    try {
      await completeMeeting.mutateAsync(meetingDate);
      toast.success("Meeting marked as complete");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed to mark complete");
    }
  };

  if (!chapterId) {
    return (
      <div className="flex flex-col items-center justify-center py-12">
        <AlertCircle className="h-12 w-12 text-status-warning-text mb-4" aria-hidden="true" />
        <h2 className="text-xl font-semibold mb-2">No Chapter Selected</h2>
        <p className="text-muted-foreground">Please select a chapter to view post-meeting reports.</p>
      </div>
    );
  }

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-12">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" aria-hidden="true" />
      </div>
    );
  }

  if (isError || !data) {
    return (
      <div className="text-center py-12">
        <p className="text-destructive">Failed to load post-meeting report</p>
      </div>
    );
  }

  const { report, completion, canManage } = data;
  const { summary, members } = report;

  const statCards = [
    { label: "Present", value: summary.attendance.present, icon: Users },
    { label: "121 Meetings", value: summary.oneToOnesTotal, icon: Handshake },
    { label: "Referrals Given", value: summary.referralsGivenTotal, icon: TrendingUp },
    { label: "Referrals Received", value: summary.referralsReceivedTotal, icon: TrendingUp },
    { label: "Visitors", value: summary.visitorsTotal, icon: UserPlus },
    { label: "Revenue (TYFCB)", value: summary.revenueTotal.toLocaleString(), icon: DollarSign },
  ];

  return (
    <div>
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-6">
        <div>
          <h1 className="text-2xl font-bold text-foreground">Post-Meeting Report</h1>
          <p className="text-muted-foreground mt-1">
            Review meeting metrics and mark the meeting as complete.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <DatePicker
            value={meetingDate}
            onChange={setMeetingDate}
          />
          {canManage && (
            <Button
              onClick={handleMarkComplete}
              disabled={completeMeeting.isPending || !!completion}
              size="sm"
            >
              {completeMeeting.isPending ? (
                <Loader2 className="h-4 w-4 animate-spin mr-2" aria-hidden="true" />
              ) : (
                <ClipboardCheck className="h-4 w-4 mr-2" aria-hidden="true" />
              )}
              {completion ? "Completed" : "Mark Complete"}
            </Button>
          )}
        </div>
      </div>

      {completion && (
        <div className="mb-4 flex items-center gap-2 text-sm text-status-success-text">
          <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>
            Meeting marked complete on{" "}
            {new Date(completion.completedAt).toLocaleString()}
          </span>
        </div>
      )}

      <div className="grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-3 mb-6">
        {statCards.map((s) => (
          <Card key={s.label}>
            <CardContent className="flex items-center gap-3 pt-4 pb-4">
              <s.icon className="h-5 w-5 shrink-0 text-muted-foreground" aria-hidden="true" />
              <div className="min-w-0">
                <p className="text-2xl font-bold tabular-nums leading-none">{s.value}</p>
                <p className="text-xs text-muted-foreground mt-1">{s.label}</p>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      <Card className="mb-6">
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Attendance Summary</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="flex flex-wrap gap-4 text-sm">
            <div>
              <span className="text-muted-foreground">Present: </span>
              <span className="font-medium tabular-nums">{summary.attendance.present}</span>
            </div>
            <div>
              <span className="text-muted-foreground">Absent: </span>
              <span className="font-medium tabular-nums">{summary.attendance.absent}</span>
            </div>
            <div>
              <span className="text-muted-foreground">Substitute: </span>
              <span className="font-medium tabular-nums">{summary.attendance.substitute}</span>
            </div>
            <div>
              <span className="text-muted-foreground">Rate: </span>
              <span className="font-medium tabular-nums">{summary.attendance.attendanceRate}%</span>
            </div>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Member Breakdown</CardTitle>
        </CardHeader>
        <CardContent>
          {members.length === 0 ? (
            <p className="text-sm text-muted-foreground py-6 text-center">
              No member data for this meeting.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b text-left text-muted-foreground">
                    <th className="pb-2 pr-4 font-medium">Member</th>
                    <th className="pb-2 pr-4 font-medium">Attendance</th>
                    <th className="pb-2 pr-4 font-medium">121s</th>
                    <th className="pb-2 pr-4 font-medium">Ref. Given</th>
                    <th className="pb-2 pr-4 font-medium">Ref. Recv</th>
                    <th className="pb-2 pr-4 font-medium">Visitors</th>
                    <th className="pb-2 font-medium">Revenue</th>
                  </tr>
                </thead>
                <tbody>
                  {members.map((m) => (
                    <tr key={m.memberId} className="border-b border-border/40 last:border-0">
                      <td className="py-2 pr-4">
                        <p className="font-medium">{m.name}</p>
                        <p className="text-xs text-muted-foreground">{m.company}</p>
                      </td>
                      <td className="py-2 pr-4">
                        <Badge
                          variant={
                            m.attendanceStatus === "PRESENT"
                              ? "default"
                              : m.attendanceStatus === "ABSENT"
                                ? "destructive"
                                : "secondary"
                          }
                        >
                          {m.attendanceStatus === "PRESENT"
                            ? "Present"
                            : m.attendanceStatus === "ABSENT"
                              ? "Absent"
                              : "Sub"}
                        </Badge>
                      </td>
                      <td className={cn("py-2 pr-4 tabular-nums")}>{m.oneToOnes}</td>
                      <td className="py-2 pr-4 tabular-nums">{m.referralsGiven}</td>
                      <td className="py-2 pr-4 tabular-nums">{m.referralsReceived}</td>
                      <td className="py-2 pr-4 tabular-nums">{m.visitorsInvited}</td>
                      <td className="py-2 tabular-nums">{m.revenueGenerated.toLocaleString()}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
