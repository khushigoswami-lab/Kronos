"use client";

import { useMemo, useState } from "react";
import { useChapterContext } from "@/contexts/ChapterContext";
import { useSession } from "next-auth/react";
import { AlertCircle, Loader2, CheckCircle2, UserX, UserCheck, Download, Printer, MessageSquare } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { DatePicker } from "@/components/ui/date-picker";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import {
  useAttendance,
  useBulkUpdateAttendance,
  type AttendanceStatus,
} from "@/hooks/useAttendance";
import { MeetingRegistrationPanel } from "@/components/attendance/MeetingRegistrationPanel";
import { attendanceReportCsv } from "@/lib/attendance/attendance-report";
import { AttendanceWhatsAppModal } from "@/components/attendance/AttendanceWhatsAppModal";

const STATUS_CYCLE: AttendanceStatus[] = ["PRESENT", "ABSENT", "SUB"];

const STATUS_META: Record<AttendanceStatus, { label: string; variant: "default" | "destructive" | "secondary" }> = {
  PRESENT: { label: "Present", variant: "default" },
  ABSENT: { label: "Absent", variant: "destructive" },
  SUB: { label: "Substitute", variant: "secondary" },
};

function todayIso(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export default function AttendancePage() {
  const { data: session } = useSession();
  const { selectedChapterId: chapterId, selectedChapter } = useChapterContext();
  const [meetingDate, setMeetingDate] = useState(todayIso());
  const [localStatuses, setLocalStatuses] = useState<Map<string, AttendanceStatus>>(new Map());
  const [dirty, setDirty] = useState(false);

  const isAuthorizedForWhatsApp = useMemo(() => {
    if (!session?.user) return false;
    if (session.user.role === "SUPER_ADMIN" || session.user.role === "CHAPTER_ADMIN") return true;
    const des = session.user.designations ?? [];
    return des.includes("attendance-coordinator") || des.includes("attendance");
  }, [session]);

  const { data, isLoading, isError } = useAttendance(chapterId ?? null, meetingDate);
  const bulkUpdate = useBulkUpdateAttendance(chapterId ?? "");

  const rows = useMemo(() => {
    if (!data) return [];
    return data.rows.map((r) => ({
      ...r,
      status: localStatuses.get(r.memberId) ?? r.status,
    }));
  }, [data, localStatuses]);

  const handleCycle = (memberId: string, current: AttendanceStatus) => {
    const idx = STATUS_CYCLE.indexOf(current);
    const next = STATUS_CYCLE[(idx + 1) % STATUS_CYCLE.length];
    setLocalStatuses((prev) => new Map(prev).set(memberId, next));
    setDirty(true);
  };

  const handleMarkAllPresent = () => {
    if (!data) return;
    const next = new Map<string, AttendanceStatus>();
    for (const r of data.rows) next.set(r.memberId, "PRESENT");
    setLocalStatuses(next);
    setDirty(true);
  };

  const handleDownloadCsv = () => {
    const csv = attendanceReportCsv(
      meetingDate,
      rows.map((r) => ({ name: r.name, company: r.company, status: r.status })),
    );
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `attendance-${meetingDate}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleSave = async () => {
    if (!chapterId || !data || !dirty) return;
    const updates = rows.map((r) => ({
      memberId: r.memberId,
      status: r.status,
    }));
    try {
      await bulkUpdate.mutateAsync({ meetingDate, updates });
      setLocalStatuses(new Map());
      setDirty(false);
      toast.success("Attendance saved");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed to save");
    }
  };

  if (!chapterId) {
    return (
      <div className="flex flex-col items-center justify-center py-12">
        <AlertCircle className="h-12 w-12 text-status-warning-text mb-4" aria-hidden="true" />
        <h2 className="text-xl font-semibold mb-2">No Chapter Selected</h2>
        <p className="text-muted-foreground">Please select a chapter to mark attendance.</p>
      </div>
    );
  }

  return (
    <div>
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-6">
        <div>
          <h1 className="text-2xl font-bold text-foreground">Attendance</h1>
          <p className="text-muted-foreground mt-1">
            Quick attendance marking — tap a member to cycle Present → Absent → Substitute.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <DatePicker value={meetingDate} onChange={(v) => { setMeetingDate(v); setLocalStatuses(new Map()); setDirty(false); }} />
          <Button variant="outline" size="sm" onClick={handleMarkAllPresent} disabled={!data}>
            Mark all present
          </Button>
          <Button variant="outline" size="sm" onClick={handleDownloadCsv} disabled={!data || rows.length === 0}>
            <Download className="h-4 w-4 mr-1" aria-hidden="true" />
            Download CSV
          </Button>
          <Button variant="outline" size="sm" onClick={() => window.print()} disabled={!data}>
            <Printer className="h-4 w-4 mr-1" aria-hidden="true" />
            Print
          </Button>
          {isAuthorizedForWhatsApp && data && (
            <AttendanceWhatsAppModal
              chapterId={chapterId}
              chapterName={selectedChapter?.name ?? "Chapter"}
              meetingDate={meetingDate}
              members={rows.map((r) => ({
                memberId: r.memberId,
                name: r.name,
                company: r.company,
                status: r.status,
                phone: r.phone ?? undefined,
              }))}
            />
          )}
          <Button size="sm" onClick={handleSave} disabled={!dirty || bulkUpdate.isPending}>
            {bulkUpdate.isPending && <Loader2 className="h-4 w-4 animate-spin mr-1" />}
            Save
          </Button>
        </div>
      </div>

      <MeetingRegistrationPanel chapterId={chapterId} meetingDate={meetingDate} />

      {isLoading && (
        <div className="flex items-center justify-center py-12">
          <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" aria-hidden="true" />
        </div>
      )}

      {isError && (
        <p className="text-destructive text-center py-12">Failed to load attendance</p>
      )}

      {data && (
        <>
          <div className="grid grid-cols-3 gap-3 mb-6">
            <Card>
              <CardContent className="flex items-center gap-3 pt-4 pb-4">
                <UserCheck className="h-5 w-5 text-emerald-600" aria-hidden="true" />
                <div>
                  <p className="text-2xl font-bold tabular-nums">{rows.filter((r) => r.status === "PRESENT").length}</p>
                  <p className="text-xs text-muted-foreground">Present</p>
                </div>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="flex items-center gap-3 pt-4 pb-4">
                <UserX className="h-5 w-5 text-red-600" aria-hidden="true" />
                <div>
                  <p className="text-2xl font-bold tabular-nums">{rows.filter((r) => r.status === "ABSENT").length}</p>
                  <p className="text-xs text-muted-foreground">Absent</p>
                </div>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="flex items-center gap-3 pt-4 pb-4">
                <CheckCircle2 className="h-5 w-5 text-amber-600" aria-hidden="true" />
                <div>
                  <p className="text-2xl font-bold tabular-nums">{rows.filter((r) => r.status === "SUB").length}</p>
                  <p className="text-xs text-muted-foreground">Substitute</p>
                </div>
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base">Members</CardTitle>
              <CardDescription>{data.summary.total} active members for {meetingDate}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-2">
              {rows.map((row) => {
                const meta = STATUS_META[row.status];
                return (
                  <div
                    key={row.memberId}
                    className="w-full flex items-center justify-between gap-2 rounded-md border border-border/60 px-3 py-2 hover:bg-accent/40 transition-colors"
                  >
                    <button
                      type="button"
                      onClick={() => handleCycle(row.memberId, row.status)}
                      className="min-w-0 flex-1 flex items-center justify-between gap-2 text-left cursor-pointer"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-medium truncate">{row.name}</p>
                        <p className="text-xs text-muted-foreground truncate">{row.company}</p>
                      </div>
                      <Badge variant={meta.variant}>{meta.label}</Badge>
                    </button>
                    {isAuthorizedForWhatsApp && (
                      <AttendanceWhatsAppModal
                        chapterId={chapterId}
                        chapterName={selectedChapter?.name ?? "Chapter"}
                        meetingDate={meetingDate}
                        members={rows.map((r) => ({
                          memberId: r.memberId,
                          name: r.name,
                          company: r.company,
                          status: r.status,
                          phone: r.phone ?? undefined,
                        }))}
                        preselectedMemberId={row.memberId}
                        triggerButton={
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-7 w-7 text-muted-foreground hover:text-emerald-600 hover:bg-emerald-500/10"
                            title={`Send WhatsApp notice to ${row.name}`}
                          >
                            <MessageSquare className="h-4 w-4" />
                          </Button>
                        }
                      />
                    )}
                  </div>
                );
              })}
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
}
