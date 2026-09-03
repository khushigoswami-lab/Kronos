"use client";

import { useState, useMemo, useEffect } from "react";
import { MessageSquare, Send, ExternalLink, Loader2, CheckCircle2 } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { toast } from "sonner";
import type { AttendanceStatus } from "@/hooks/useAttendance";

export type AttendanceNotificationType = "ABSENCE_2" | "ABSENCE_3" | "SUBSTITUTE_ARRANGED";

export interface AttendanceMemberOption {
  memberId: string;
  name: string;
  company?: string;
  status: AttendanceStatus;
  phone?: string;
}

interface AttendanceWhatsAppModalProps {
  chapterId: string;
  chapterName: string;
  meetingDate: string;
  members: AttendanceMemberOption[];
  triggerButton?: React.ReactNode;
  preselectedMemberId?: string;
}

function getDefaultMessage(
  type: AttendanceNotificationType,
  memberName: string,
  chapterName: string,
  meetingDate: string
): string {
  const name = memberName || "Member";
  const chapter = chapterName || "BNI Chapter";

  switch (type) {
    case "ABSENCE_2":
      return `Dear ${name},\n\nWe missed having you at today's ${chapter} meeting (${meetingDate}).\n\nAs this is your 2nd absence, please ensure you arrange a substitute for upcoming meetings so your business remains represented and your attendance standing stays green.\n\nBest regards,\nAttendance Coordinator, ${chapter}`;
    case "ABSENCE_3":
      return `Dear ${name},\n\nWe noticed your absence at today's ${chapter} meeting (${meetingDate}).\n\nThis marks your 3rd absence. Per BNI attendance guidelines, 3 absences require a review with the Membership Committee. Please connect with the Vice President or Attendance Coordinator at your earliest convenience.\n\nBest regards,\nAttendance Coordinator, ${chapter}`;
    case "SUBSTITUTE_ARRANGED":
      return `Dear ${name},\n\nThank you for arranging a substitute for today's ${chapter} meeting (${meetingDate}).\n\nYour substitute represented your business effectively and supported our chapter's commitment to consistent networking.\n\nBest regards,\nAttendance Coordinator, ${chapter}`;
  }
}

export function AttendanceWhatsAppModal({
  chapterId,
  chapterName,
  meetingDate,
  members,
  triggerButton,
  preselectedMemberId,
}: AttendanceWhatsAppModalProps) {
  const [open, setOpen] = useState(false);
  const [selectedMemberId, setSelectedMemberId] = useState<string>(
    preselectedMemberId || members[0]?.memberId || ""
  );
  const [notifType, setNotifType] = useState<AttendanceNotificationType>("ABSENCE_2");
  const [customMessage, setCustomMessage] = useState<string>("");
  const [isSending, setIsSending] = useState(false);

  const selectedMember = useMemo(
    () => members.find((m) => m.memberId === selectedMemberId),
    [members, selectedMemberId]
  );

  // Auto-generate template text when member, type, or date changes
  useEffect(() => {
    const text = getDefaultMessage(
      notifType,
      selectedMember?.name ?? "Member",
      chapterName,
      meetingDate
    );
    setCustomMessage(text);
  }, [notifType, selectedMember, chapterName, meetingDate]);

  const handleSend = async () => {
    if (!selectedMemberId || !customMessage.trim()) {
      toast.error("Please select a member and enter a message.");
      return;
    }

    setIsSending(true);
    try {
      const res = await fetch(`/api/chapters/${chapterId}/whatsapp/attendance-notice`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          memberId: selectedMemberId,
          notificationType: notifType,
          message: customMessage,
          meetingDate,
        }),
      });

      const data = await res.json().catch(() => ({}));

      if (res.ok && data.ok) {
        toast.success(`WhatsApp notice sent to ${selectedMember?.name}!`);
        setOpen(false);
      } else if (data.fallback === "wa.me" && data.waUrl) {
        toast.info("WhatsApp Cloud API unconfigured; opening WhatsApp Web.");
        window.open(data.waUrl, "_blank");
        setOpen(false);
      } else {
        toast.error(data.error || "Failed to send WhatsApp message");
      }
    } catch {
      toast.error("Failed to connect to WhatsApp service");
    } finally {
      setIsSending(false);
    }
  };

  const handleOpenWhatsAppWeb = () => {
    if (!selectedMember) return;
    const phone = (selectedMember.phone || "").replace(/\D/g, "");
    const url = `https://wa.me/${phone}?text=${encodeURIComponent(customMessage)}`;
    window.open(url, "_blank");
    setOpen(false);
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        {triggerButton || (
          <Button
            variant="outline"
            size="sm"
            className="gap-2 border-emerald-600/30 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-500/10"
          >
            <MessageSquare className="h-4 w-4 text-emerald-600" />
            <span>WhatsApp Notice</span>
          </Button>
        )}
      </DialogTrigger>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-lg">
            <MessageSquare className="h-5 w-5 text-emerald-600" />
            Send Attendance WhatsApp Notice
          </DialogTitle>
          <DialogDescription>
            Notify members regarding consecutive absences or substitute confirmation.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-2">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold">Select Member</Label>
              <Select value={selectedMemberId} onValueChange={setSelectedMemberId}>
                <SelectTrigger>
                  <SelectValue placeholder="Choose a member" />
                </SelectTrigger>
                <SelectContent className="max-h-56">
                  {members.map((m) => (
                    <SelectItem key={m.memberId} value={m.memberId}>
                      {m.name} ({m.status})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-semibold">Notice Type</Label>
              <Select
                value={notifType}
                onValueChange={(val) => setNotifType(val as AttendanceNotificationType)}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ABSENCE_2">2nd Absence Notice</SelectItem>
                  <SelectItem value="ABSENCE_3">3rd Absence Notice</SelectItem>
                  <SelectItem value="SUBSTITUTE_ARRANGED">Substitute Arranged</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <Label className="text-xs font-semibold">Message Body</Label>
              <span className="text-[11px] text-muted-foreground">Editable message</span>
            </div>
            <Textarea
              rows={6}
              value={customMessage}
              onChange={(e) => setCustomMessage(e.target.value)}
              className="font-mono text-xs leading-relaxed"
            />
          </div>
        </div>

        <DialogFooter className="flex flex-col sm:flex-row sm:justify-between gap-2">
          <Button
            type="button"
            variant="ghost"
            onClick={handleOpenWhatsAppWeb}
            className="gap-1.5 text-xs"
            title="Open in WhatsApp Web with prefilled message"
          >
            <ExternalLink className="h-3.5 w-3.5" />
            Open in WhatsApp Web
          </Button>

          <div className="flex items-center gap-2 justify-end">
            <Button
              type="button"
              variant="outline"
              onClick={() => setOpen(false)}
              disabled={isSending}
            >
              Cancel
            </Button>
            <Button
              type="button"
              onClick={handleSend}
              disabled={isSending || !selectedMemberId}
              className="gap-2 bg-emerald-600 hover:bg-emerald-700 text-white"
            >
              {isSending ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Send className="h-4 w-4" />
              )}
              Send via Cloud API
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
