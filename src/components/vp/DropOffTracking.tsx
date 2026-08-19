"use client";

import { useMemo } from "react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Loader2, TrendingDown, TrendingUp, Users, UserMinus, Link2 } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import {
  useDropOff,
  useSetConnectedBy,
  type DropOffData,
  type DropOffMemberRow,
} from "@/hooks/useDropOff";

const MONTH_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function monthLabel(yyyyMm: string): string {
  const [y, m] = yyyyMm.split("-").map(Number);
  return `${MONTH_SHORT[m - 1]} ${String(y).slice(2)}`;
}

function formatDate(value: string | null | undefined): string {
  if (!value) return "—";
  return new Date(value).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

function ConnectedBySelect({
  row,
  options,
  onSet,
  pending,
}: {
  row: DropOffMemberRow;
  options: { id: string; name: string }[];
  onSet: (memberId: string, connectedByMemberId: string | null) => void;
  pending: boolean;
}) {
  const value = row.connectedById ?? "none";
  // A member can never be connected by themselves.
  const filteredOptions = options.filter((o) => o.id !== row.id);
  return (
    <Select
      value={value}
      disabled={pending}
      onValueChange={(v) => onSet(row.id, v === "none" ? null : v)}
    >
      <SelectTrigger
        className="h-8 w-[10.5rem] text-xs"
        aria-label={`Connected by for ${row.name}`}
      >
        <Link2 className="h-3 w-3 text-muted-foreground mr-1 shrink-0" aria-hidden="true" />
        <SelectValue placeholder="Connected by" />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="none" className="text-xs">
          Not recorded
        </SelectItem>
        {filteredOptions.map((m) => (
          <SelectItem key={m.id} value={m.id} className="text-xs">
            {m.name}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

function MemberList({
  title,
  emptyText,
  rows,
  options,
  onSet,
  pending,
  dateLabel,
  dateValue,
}: {
  title: string;
  emptyText: string;
  rows: DropOffMemberRow[];
  options: { id: string; name: string }[];
  onSet: (memberId: string, connectedByMemberId: string | null) => void;
  pending: boolean;
  dateLabel: string;
  dateValue: (row: DropOffMemberRow) => string | null | undefined;
}) {
  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-sm">{title}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-2">
        {rows.length === 0 && (
          <p className="text-sm text-muted-foreground py-4 text-center">{emptyText}</p>
        )}
        {rows.map((row) => (
          <div
            key={row.id}
            className="flex items-center justify-between gap-2 rounded-md border border-border/60 px-3 py-2"
          >
            <div className="min-w-0">
              <p className="text-sm font-medium truncate">{row.name}</p>
              <p className="text-xs text-muted-foreground truncate">
                {row.company} · {dateLabel} {formatDate(dateValue(row))}
              </p>
            </div>
            <ConnectedBySelect row={row} options={options} onSet={onSet} pending={pending} />
          </div>
        ))}
      </CardContent>
    </Card>
  );
}

export function DropOffTracking({ chapterId }: { chapterId: string }) {
  const { data, isLoading, isError } = useDropOff(chapterId);
  const setConnectedBy = useSetConnectedBy(chapterId);

  const maxMonthValue = useMemo(() => {
    if (!data) return 1;
    const max = Math.max(
      1,
      ...data.byMonth.map((m) => Math.max(m.joined, m.dropped)),
    );
    return max;
  }, [data]);

  const handleSetConnectedBy = async (memberId: string, connectedByMemberId: string | null) => {
    try {
      await setConnectedBy.mutateAsync({ memberId, connectedByMemberId });
      toast.success("Connected by saved");
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Failed to save connected by",
      );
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
        <CardContent className="py-10 text-center">
          <p className="text-sm text-destructive" role="alert">
            Could not load drop-off data. Try refreshing the page.
          </p>
        </CardContent>
      </Card>
    );
  }

  const summary: DropOffData["summary"] = data.summary;
  const statCards = [
    {
      label: "Active members",
      value: summary.active,
      icon: Users,
      tone: "text-emerald-600 dark:text-emerald-400",
    },
    {
      label: "Joined",
      value: summary.joinedTotal,
      icon: TrendingUp,
      tone: "text-emerald-600 dark:text-emerald-400",
    },
    {
      label: "Dropped",
      value: summary.droppedTotal,
      icon: UserMinus,
      tone: "text-red-600 dark:text-red-400",
    },
    {
      label: "Net",
      value: summary.netTotal,
      icon: TrendingDown,
      tone: summary.netTotal >= 0 ? "text-emerald-600 dark:text-emerald-400" : "text-red-600 dark:text-red-400",
    },
  ];

  return (
    <div className="space-y-4">
      {/* Summary cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {statCards.map((s) => (
          <Card key={s.label}>
            <CardContent className="flex items-center gap-3 pt-4 pb-4">
              <s.icon className={cn("h-5 w-5 shrink-0", s.tone)} aria-hidden="true" />
              <div className="min-w-0">
                <p className="text-2xl font-bold tabular-nums leading-none">{s.value}</p>
                <p className="text-xs text-muted-foreground mt-1">{s.label}</p>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      {/* 12-month joined vs dropped */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-sm">Membership drop-off — last 12 months</CardTitle>
          <CardDescription>
            Members who joined versus members who left (INACTIVE). This is a membership funnel, not form-abandon tracking. On-leave members are not counted as dropped.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="flex items-end gap-2 overflow-x-auto pb-1">
            {data.byMonth.map((m) => (
              <div
                key={m.month}
                className="flex min-w-[2rem] flex-1 flex-col items-center gap-1"
                title={`${monthLabel(m.month)}: ${m.joined} joined, ${m.dropped} dropped`}
              >
                <div className="flex w-full items-end justify-center gap-[3px]">
                  <span
                    className="block w-2.5 rounded-t-sm bg-emerald-500/80"
                    style={{ height: `${Math.max(2, (m.joined / maxMonthValue) * 56)}px` }}
                    aria-hidden="true"
                  />
                  <span
                    className="block w-2.5 rounded-t-sm bg-red-500/80"
                    style={{ height: `${Math.max(2, (m.dropped / maxMonthValue) * 56)}px` }}
                    aria-hidden="true"
                  />
                </div>
                <span className="text-[10px] text-muted-foreground tabular-nums">
                  {monthLabel(m.month)}
                </span>
              </div>
            ))}
          </div>
          <div className="mt-2 flex items-center gap-4 text-xs text-muted-foreground">
            <span className="flex items-center gap-1.5">
              <span className="inline-block h-2.5 w-2.5 rounded-sm bg-emerald-500/80" aria-hidden="true" />
              Joined
            </span>
            <span className="flex items-center gap-1.5">
              <span className="inline-block h-2.5 w-2.5 rounded-sm bg-red-500/80" aria-hidden="true" />
              Dropped
            </span>
          </div>
        </CardContent>
      </Card>

      {/* Member lists with "connected by" follow-up */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <MemberList
          title={`Dropped members (${data.droppedMembers.length})`}
          emptyText="No dropped members yet. When a member becomes INACTIVE they'll show up here."
          rows={data.droppedMembers}
          options={data.activeMembers}
          onSet={handleSetConnectedBy}
          pending={setConnectedBy.isPending}
          dateLabel="Dropped"
          dateValue={(r) => r.droppedAt}
        />
        <MemberList
          title={`Recently joined (${data.recentJoined.length})`}
          emptyText="No members yet."
          rows={data.recentJoined}
          options={data.activeMembers}
          onSet={handleSetConnectedBy}
          pending={setConnectedBy.isPending}
          dateLabel="Joined"
          dateValue={(r) => r.joinDate}
        />
      </div>
    </div>
  );
}
