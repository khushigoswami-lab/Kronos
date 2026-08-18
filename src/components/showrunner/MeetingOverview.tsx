"use client";

import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Link as ExternalLink, Presentation, Users, CalendarDays, FileText } from "lucide-react";
import Link from "next/link";
import { useShowrunnerSummary } from "@/hooks/useShowrunner";

function formatDate(iso: string | null | undefined): string {
  if (!iso) return "—";
  return new Date(`${iso}T00:00:00`).toLocaleDateString(undefined, {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

function StatCard({
  label,
  value,
  icon: Icon,
}: {
  label: string;
  value: string;
  icon: typeof Users;
}) {
  return (
    <Card>
      <CardContent className="pt-4 pb-4 flex items-start gap-3">
        <div className="rounded-md bg-primary/10 p-2 text-primary">
          <Icon className="h-4 w-4" aria-hidden="true" />
        </div>
        <div>
          <p className="text-xs text-muted-foreground">{label}</p>
          <p className="text-lg font-semibold tabular-nums">{value}</p>
        </div>
      </CardContent>
    </Card>
  );
}

export function MeetingOverview({ chapterId }: { chapterId: string }) {
  const { data, isLoading, isError } = useShowrunnerSummary(chapterId);
  const summary = data?.data;

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <StatCard
          label="Next meeting"
          icon={CalendarDays}
          value={summary ? formatDate(summary.nextMeetingDate) : "—"}
        />
        <StatCard
          label="Active members"
          icon={Users}
          value={summary ? String(summary.members.active) : "—"}
        />
        <StatCard
          label="Open president to-dos"
          icon={FileText}
          value={summary ? String(summary.todos.open) : "—"}
        />
        <StatCard
          label="Pending profile reviews"
          icon={ExternalLink}
          value={summary ? String(summary.profileSubmissions.pending) : "—"}
        />
      </div>

      <Card>
        <CardContent className="pt-4 pb-4 flex flex-col sm:flex-row sm:items-center gap-3 justify-between">
          <div className="text-sm">
            {summary?.lastDeck ? (
              <div className="flex items-center gap-2 flex-wrap">
                <Presentation className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
                <span className="font-medium">
                  Last deck: {summary.lastDeck.slidesCount} slides
                </span>
                <span className="text-xs text-muted-foreground">
                  generated {new Date(summary.lastDeck.generatedAt).toLocaleString()}
                </span>
              </div>
            ) : (
              <span className="text-muted-foreground">
                No deck generated yet — trigger one below.
              </span>
            )}
            {summary && (
              <div className="mt-1.5 flex items-center gap-2 flex-wrap text-xs text-muted-foreground">
                <Badge variant="outline" className="font-normal">
                  {summary.members.total} members
                </Badge>
                <Badge variant="outline" className="font-normal">
                  {summary.scripts.count} scripts
                </Badge>
                <Badge variant="outline" className="font-normal">
                  {summary.todos.open}/{summary.todos.total} to-dos open
                </Badge>
                <Badge variant="outline" className="font-normal">
                  {summary.seating.published ? "Seating published" : "No seating published"}
                </Badge>
              </div>
            )}
          </div>
          <Button asChild variant="outline" size="sm">
            <Link href="/slide-manager">
              <Presentation className="h-4 w-4 mr-1.5" aria-hidden="true" />
              Review presentation
            </Link>
          </Button>
        </CardContent>
      </Card>

      {isLoading && (
        <p className="text-sm text-muted-foreground animate-pulse">Loading meeting data…</p>
      )}
      {isError && (
        <p className="text-sm text-destructive" role="alert">
          Could not load meeting data. Try refreshing the page.
        </p>
      )}
    </div>
  );
}
