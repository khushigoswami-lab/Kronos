import { cookies } from "next/headers";
import { canAccessPublicChapter } from "@/lib/public-pin";
import { PublicPinGate } from "@/components/public/PublicPinGate";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { CheckCircle2, HelpCircle, XCircle } from "lucide-react";
import { resolveChapterByToken } from "@/lib/public-token";
import { cn } from "@/lib/utils";

const RESPONSE_META = {
  ATTENDING: {
    label: "Attending",
    message: "Thank you! We look forward to seeing you at the meeting.",
    icon: CheckCircle2,
    className: "text-emerald-600",
  },
  MAYBE: {
    label: "Maybe Attending",
    message: "Thanks for letting us know. Please update your response when you are sure.",
    icon: HelpCircle,
    className: "text-amber-600",
  },
  NOT_ATTENDING: {
    label: "Will Not Attend",
    message: "Thanks for letting us know you cannot make it this week.",
    icon: XCircle,
    className: "text-red-600",
  },
} as const;

export default async function MeetingConfirmedPage({
  params,
  searchParams,
}: {
  params: Promise<{ token: string; memberId: string }>;
  searchParams: Promise<{ date?: string; response?: string }>;
}) {
  const { token, memberId } = await params;
  const { date, response } = await searchParams;

  const chapter = await resolveChapterByToken(token);
  if (!chapter) notFound();
  if (!canAccessPublicChapter(await cookies(), chapter)) {
    return <PublicPinGate pinRequired={true} token={token} chapterName={chapter.name}>{null}</PublicPinGate>;
  }

  if (chapter.matchedBy === "token") {
    const qs = new URLSearchParams();
    if (date) qs.set("date", date);
    if (response) qs.set("response", response);
    const suffix = qs.toString() ? `?${qs.toString()}` : "";
    redirect(`/meeting/${chapter.slug}/${memberId}/confirmed${suffix}`);
  }

  if (
    !response ||
    !["ATTENDING", "MAYBE", "NOT_ATTENDING"].includes(response)
  ) {
    notFound();
  }

  const meta = RESPONSE_META[response as keyof typeof RESPONSE_META];
  const Icon = meta.icon;

  const meetingDateLabel = date
    ? new Date(`${date}T00:00:00`).toLocaleDateString("en-IN", {
        weekday: "long",
        year: "numeric",
        month: "long",
        day: "numeric",
      })
    : null;

  return (
    <div className="min-h-screen flex items-center justify-center px-4 py-8">
      <div className="max-w-md w-full rounded-2xl border border-border bg-card p-8 text-center shadow-lg space-y-5">
        <Icon className={cn("h-16 w-16 mx-auto", meta.className)} aria-hidden="true" />
        
        <div>
          <h1 className="text-2xl font-bold text-foreground">Response Recorded</h1>
          <p className="text-sm text-muted-foreground mt-0.5">{chapter.name}</p>
          {meetingDateLabel && (
            <p className="text-xs text-muted-foreground mt-1">{meetingDateLabel}</p>
          )}
        </div>

        <div>
          <span className="inline-flex items-center rounded-full bg-muted px-3.5 py-1 text-sm font-semibold">
            {meta.label}
          </span>
          <p className="text-sm text-muted-foreground mt-2">{meta.message}</p>
        </div>

        <div className="rounded-xl border border-emerald-500/20 bg-emerald-500/5 p-3.5 text-left text-xs text-muted-foreground space-y-1">
          <p className="font-semibold text-foreground flex items-center gap-1.5 text-emerald-600 dark:text-emerald-400">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            Queued for Leadership Team
          </p>
          <p>
            Your RSVP has been submitted to the chapter&apos;s <strong>Attendance Coordinator</strong> and <strong>Vice President</strong>.
          </p>
        </div>

        <div className="pt-2 space-y-2.5">
          <Link
            href={`/profile/${chapter.slug}/${memberId}`}
            className="w-full flex items-center justify-center py-2.5 px-4 rounded-xl bg-primary text-primary-foreground text-sm font-medium hover:bg-primary/90 transition-colors shadow-sm"
          >
            Update Profile, Bio & Showcase Photos
          </Link>
          
          <Link
            href={`/meeting/${chapter.slug}`}
            className="w-full flex items-center justify-center py-2.5 px-4 rounded-xl border border-border bg-background text-foreground text-sm font-medium hover:bg-muted transition-colors"
          >
            Back to Chapter Roster
          </Link>

          <Link
            href={`/meeting/${chapter.slug}/${memberId}${date ? `?date=${date}` : ""}`}
            className="inline-block text-xs text-muted-foreground hover:text-primary transition-colors underline pt-1"
          >
            Change my attendance response
          </Link>
        </div>
      </div>
    </div>
  );
}
