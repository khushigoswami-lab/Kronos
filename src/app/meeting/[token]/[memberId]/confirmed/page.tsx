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
    <div className="min-h-screen flex items-center justify-center px-4">
      <div className="max-w-md w-full rounded-2xl border border-border bg-card p-8 text-center shadow-sm">
        <Icon className={cn("h-14 w-14 mx-auto mb-4", meta.className)} aria-hidden="true" />
        <h1 className="text-2xl font-bold text-foreground mb-2">Response Recorded</h1>
        <p className="text-sm text-muted-foreground mb-1">{chapter.name}</p>
        {meetingDateLabel && (
          <p className="text-sm text-muted-foreground mb-4">{meetingDateLabel}</p>
        )}
        <p className="inline-flex items-center rounded-full bg-muted px-3 py-1 text-sm font-medium mb-4">
          {meta.label}
        </p>
        <p className="text-sm text-muted-foreground">{meta.message}</p>
        <Link
          href={`/meeting/${chapter.slug}/${memberId}${date ? `?date=${date}` : ""}`}
          className="inline-block mt-6 text-sm text-primary hover:underline"
        >
          Change my response
        </Link>
      </div>
    </div>
  );
}
