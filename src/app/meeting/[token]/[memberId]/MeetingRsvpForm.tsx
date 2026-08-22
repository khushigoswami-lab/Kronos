"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  CalendarCheck,
  CheckCircle2,
  HelpCircle,
  Loader2,
  User,
  XCircle,
} from "lucide-react";
import { cn } from "@/lib/utils";
import type { MeetingRegistrationResponse } from "@/hooks/useMeetingRegistration";

const OPTIONS: Array<{
  value: MeetingRegistrationResponse;
  label: string;
  description: string;
  icon: typeof CheckCircle2;
  className: string;
}> = [
  {
    value: "ATTENDING",
    label: "Attending",
    description: "I will be at the meeting",
    icon: CheckCircle2,
    className: "border-emerald-500/40 hover:border-emerald-500 hover:bg-emerald-500/5",
  },
  {
    value: "MAYBE",
    label: "Maybe Attending",
    description: "I am not sure yet",
    icon: HelpCircle,
    className: "border-amber-500/40 hover:border-amber-500 hover:bg-amber-500/5",
  },
  {
    value: "NOT_ATTENDING",
    label: "Will Not Attend",
    description: "I cannot make it this week",
    icon: XCircle,
    className: "border-red-500/40 hover:border-red-500 hover:bg-red-500/5",
  },
];

export function MeetingRsvpForm({
  token,
  memberId,
  memberName,
  company,
  chapterName,
  meetingDate,
  meetingDateLabel,
  initialResponse,
}: {
  token: string;
  memberId: string;
  memberName: string;
  company: string;
  chapterName: string;
  meetingDate: string;
  meetingDateLabel: string;
  initialResponse: MeetingRegistrationResponse | null;
}) {
  const router = useRouter();
  const [selected, setSelected] = useState<MeetingRegistrationResponse | null>(
    initialResponse,
  );
  const [substituteName, setSubstituteName] = useState("");
  const [oneToOnes, setOneToOnes] = useState("");
  const [referrals, setReferrals] = useState("");
  const [tyfcb, setTyfcb] = useState("");
  const [visitors, setVisitors] = useState("");
  const [paymentOption, setPaymentOption] = useState<"VENUE" | "ONLINE" | "NONE">("NONE");

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setSelected(initialResponse);
  }, [initialResponse]);

  const handleSubmit = async () => {
    if (!selected) return;
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch(
        `/api/public/${token}/members/${memberId}/meeting-registration`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            meetingDate,
            response: selected,
            substituteName: substituteName || undefined,
            oneToOnes: oneToOnes ? Number(oneToOnes) : undefined,
            referrals: referrals ? Number(referrals) : undefined,
            tyfcb: tyfcb ? Number(tyfcb) : undefined,
            visitors: visitors ? Number(visitors) : undefined,
            paymentMethod: paymentOption,
          }),
        },
      );
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || "Failed to submit response");
      }
      router.push(`/profile/${token}/${memberId}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to submit response");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex flex-col min-h-screen">
      <div className="bg-card border-b border-border shadow-sm">
        <div className="max-w-2xl mx-auto px-4 py-6 sm:px-6 text-center">
          <h1 className="text-2xl sm:text-3xl font-bold text-foreground">
            Confirm Attendance & Slips
          </h1>
          <p className="text-sm text-muted-foreground mt-1">{chapterName}</p>
        </div>
      </div>

      <div className="max-w-2xl mx-auto w-full px-4 sm:px-6 py-6 space-y-6">
        <div className="rounded-xl border border-border bg-card p-4">
          <div className="flex items-start gap-3">
            <div className="flex items-center justify-center w-10 h-10 rounded-full bg-primary/10 text-primary shrink-0">
              <User className="w-5 h-5" />
            </div>
            <div>
              <p className="font-semibold text-foreground">{memberName}</p>
              <p className="text-sm text-muted-foreground">{company}</p>
            </div>
          </div>
          <div className="flex items-center gap-2 mt-4 text-sm text-muted-foreground">
            <CalendarCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{meetingDateLabel}</span>
          </div>
        </div>

        <div className="space-y-3">
          <p className="text-sm font-medium text-foreground">
            Will you attend this meeting?
          </p>
          {OPTIONS.map((option) => {
            const Icon = option.icon;
            const isSelected = selected === option.value;
            return (
              <button
                key={option.value}
                type="button"
                onClick={() => setSelected(option.value)}
                className={cn(
                  "w-full flex items-center gap-3 rounded-xl border-2 p-4 text-left transition-all",
                  option.className,
                  isSelected && "ring-2 ring-primary ring-offset-2 ring-offset-background",
                )}
              >
                <Icon className="h-5 w-5 shrink-0" aria-hidden="true" />
                <div>
                  <p className="font-medium text-foreground">{option.label}</p>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    {option.description}
                  </p>
                </div>
              </button>
            );
          })}
        </div>

        {selected === "MAYBE" && (
          <div className="rounded-xl border border-border bg-card p-4 space-y-2">
            <label className="text-xs font-medium text-muted-foreground">
              Substitute Name (if sending a substitute)
            </label>
            <input
              type="text"
              placeholder="e.g. John Doe"
              value={substituteName}
              onChange={(e) => setSubstituteName(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-border bg-background text-sm"
            />
          </div>
        )}

        {error && <p className="text-sm text-destructive">{error}</p>}

        <button
          type="button"
          onClick={handleSubmit}
          disabled={!selected || submitting}
          className="w-full rounded-xl bg-primary text-primary-foreground py-3 font-medium disabled:opacity-50 flex items-center justify-center gap-2 shadow-sm active:scale-[0.99] transition-all"
        >
          {submitting && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
          {initialResponse ? "Update & Continue to Member Profile" : "Submit & Continue to Member Profile"}
        </button>
      </div>
    </div>
  );
}
