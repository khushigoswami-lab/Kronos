"use client";

import { useMemo, useState } from "react";
import {
  CheckCircle2,
  Copy,
  HelpCircle,
  Link2,
  Loader2,
  MessageCircle,
  UserX,
  Users,
} from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import {
  useMeetingRegistrations,
  type MeetingRegistrationResponse,
} from "@/hooks/useMeetingRegistration";

const RESPONSE_META: Record<
  MeetingRegistrationResponse,
  { label: string; variant: "default" | "secondary" | "destructive" }
> = {
  ATTENDING: { label: "Attending", variant: "default" },
  MAYBE: { label: "Maybe", variant: "secondary" },
  NOT_ATTENDING: { label: "Declined", variant: "destructive" },
};

export function MeetingRegistrationPanel({
  chapterId,
  meetingDate,
}: {
  chapterId: string;
  meetingDate: string;
}) {
  const { data, isLoading, isError } = useMeetingRegistrations(chapterId, meetingDate);
  const [sendingCloud, setSendingCloud] = useState(false);

  const shareUrl = useMemo(() => {
    if (!data?.publicFormUrl || typeof window === "undefined") return "";
    return `${window.location.origin}${data.publicFormUrl}`;
  }, [data?.publicFormUrl]);

  const whatsappUrl = useMemo(() => {
    if (!shareUrl || !data) return "";
    const text = encodeURIComponent(
      `Please confirm your attendance for ${data.chapterName} on ${meetingDate}: ${shareUrl}`,
    );
    return `https://wa.me/?text=${text}`;
  }, [shareUrl, data, meetingDate]);

  const handleCopy = async () => {
    if (!shareUrl) return;
    try {
      await navigator.clipboard.writeText(shareUrl);
      toast.success("RSVP link copied");
    } catch {
      toast.error("Could not copy link");
    }
  };

  const handleCloudInvite = async () => {
    setSendingCloud(true);
    try {
      const res = await fetch(`/api/chapters/${chapterId}/whatsapp/rsvp-invite`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ meetingDate }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        error?: string;
        fallback?: string;
        sent?: number;
      };
      if (!res.ok) {
        if (json.fallback === "wa.me") {
          toast.error("WhatsApp Cloud API is not configured. Use the WhatsApp invite link instead.");
        } else {
          toast.error(json.error || "Failed to send Cloud API invites");
        }
        return;
      }
      toast.success(`Sent ${json.sent ?? 0} WhatsApp RSVP invite${json.sent === 1 ? "" : "s"}`);
    } catch {
      toast.error("Failed to send Cloud API invites");
    } finally {
      setSendingCloud(false);
    }
  };

  if (isLoading) {
    return (
      <Card>
        <CardContent className="flex items-center justify-center py-10">
          <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" aria-hidden="true" />
        </CardContent>
      </Card>
    );
  }

  if (isError || !data) {
    return (
      <Card>
        <CardContent className="py-6 text-sm text-destructive text-center">
          Failed to load pre-meeting RSVPs
        </CardContent>
      </Card>
    );
  }

  const { summary } = data;

  return (
    <Card className="mb-6">
      <CardHeader className="pb-3">
        <CardTitle className="text-base">Pre-Meeting RSVP</CardTitle>
        <CardDescription>
          Share the form with members and track responses in real time.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" onClick={handleCopy} disabled={!shareUrl}>
            <Copy className="h-4 w-4 mr-2" aria-hidden="true" />
            Copy link
          </Button>
          {whatsappUrl && (
            <Button variant="outline" size="sm" asChild>
              <a href={whatsappUrl} target="_blank" rel="noopener noreferrer">
                <MessageCircle className="h-4 w-4 mr-2" aria-hidden="true" />
                WhatsApp invite
              </a>
            </Button>
          )}
          <Button
            variant="outline"
            size="sm"
            onClick={handleCloudInvite}
            disabled={sendingCloud}
          >
            {sendingCloud && <Loader2 className="h-4 w-4 mr-2 animate-spin" aria-hidden="true" />}
            Send Cloud API invites
          </Button>
          {shareUrl && (
            <Button variant="ghost" size="sm" asChild>
              <a href={data.publicFormUrl} target="_blank" rel="noopener noreferrer">
                <Link2 className="h-4 w-4 mr-2" aria-hidden="true" />
                Open form
              </a>
            </Button>
          )}
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
          <Stat icon={Users} label="Responses" value={summary.totalResponses} />
          <Stat icon={CheckCircle2} label="Attending" value={summary.attending} />
          <Stat icon={HelpCircle} label="Maybe" value={summary.maybe} />
          <Stat icon={UserX} label="Declined" value={summary.notAttending} />
          <Stat icon={Users} label="No response" value={summary.noResponse} />
        </div>

        <div className="space-y-2 max-h-64 overflow-y-auto">
          {data.members.map((member) => (
            <div
              key={member.memberId}
              className="flex items-center justify-between gap-2 rounded-md border border-border/60 px-3 py-2"
            >
              <div className="min-w-0">
                <p className="text-sm font-medium truncate">{member.name}</p>
                <p className="text-xs text-muted-foreground truncate">{member.company}</p>
              </div>
              {member.response ? (
                <Badge variant={RESPONSE_META[member.response].variant}>
                  {RESPONSE_META[member.response].label}
                </Badge>
              ) : (
                <Badge variant="outline">Pending</Badge>
              )}
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}

function Stat({
  icon: Icon,
  label,
  value,
}: {
  icon: typeof Users;
  label: string;
  value: number;
}) {
  return (
    <div className={cn("rounded-lg border border-border/60 p-3")}>
      <div className="flex items-center gap-2 text-muted-foreground mb-1">
        <Icon className="h-4 w-4" aria-hidden="true" />
        <span className="text-xs">{label}</span>
      </div>
      <p className="text-xl font-bold tabular-nums">{value}</p>
    </div>
  );
}
