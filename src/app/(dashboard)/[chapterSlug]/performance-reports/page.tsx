"use client";

import { useState } from "react";
import { useChapterContext } from "@/contexts/ChapterContext";
import { AlertCircle, Loader2, TrendingUp, Users, Handshake, DollarSign, UserPlus } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { usePerformanceReport } from "@/hooks/usePerformanceReport";
import { cn } from "@/lib/utils";

export default function PerformanceReportsPage() {
  const { selectedChapterId: chapterId } = useChapterContext();
  const [order, setOrder] = useState<"referrals" | "seating">("referrals");
  const { data, isLoading, isError } = usePerformanceReport(chapterId ?? null, undefined, order);

  if (!chapterId) {
    return (
      <div className="flex flex-col items-center justify-center py-12">
        <AlertCircle className="h-12 w-12 text-status-warning-text mb-4" aria-hidden="true" />
        <h2 className="text-xl font-semibold mb-2">No Chapter Selected</h2>
        <p className="text-muted-foreground">Please select a chapter to view performance reports.</p>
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
        <p className="text-destructive">Failed to load performance report</p>
      </div>
    );
  }

  const { summary, members } = data;

  const statCards = [
    { label: "121 Meetings", value: summary.oneToOnesTotal, icon: Handshake },
    { label: "Referrals Given", value: summary.referralsGivenTotal, icon: TrendingUp },
    { label: "Referrals Received", value: summary.referralsReceivedTotal, icon: TrendingUp },
    { label: "Visitors", value: summary.visitorsTotal, icon: UserPlus },
    { label: "Revenue (TYFCB)", value: summary.revenueTotal.toLocaleString(), icon: DollarSign },
    { label: "Avg Attendance", value: `${summary.averageAttendanceRate}%`, icon: Users },
  ];

  return (
    <div>
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-foreground">Performance Reports</h1>
        <p className="text-muted-foreground mt-1">
          Chapter performance for {summary.reportMonth} — referrals, visitors, 121s, revenue, and attendance.
        </p>
        <div className="mt-3 flex gap-2">
          <Button
            variant={order === "referrals" ? "default" : "outline"}
            size="sm"
            onClick={() => setOrder("referrals")}
          >
            Sort by referrals
          </Button>
          <Button
            variant={order === "seating" ? "default" : "outline"}
            size="sm"
            onClick={() => setOrder("seating")}
          >
            Order by seating
          </Button>
        </div>
      </div>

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

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Member Breakdown</CardTitle>
        </CardHeader>
        <CardContent>
          {members.length === 0 ? (
            <p className="text-sm text-muted-foreground py-6 text-center">
              No activity data for this period. Import PALMS or run BNI fetch first.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b text-left text-muted-foreground">
                    <th className="pb-2 pr-4 font-medium">Member</th>
                    <th className="pb-2 pr-4 font-medium">121s</th>
                    <th className="pb-2 pr-4 font-medium">Ref. Given</th>
                    <th className="pb-2 pr-4 font-medium">Ref. Recv</th>
                    <th className="pb-2 pr-4 font-medium">Visitors</th>
                    <th className="pb-2 pr-4 font-medium">Revenue</th>
                    <th className="pb-2 font-medium">Attendance</th>
                  </tr>
                </thead>
                <tbody>
                  {members.map((m) => (
                    <tr key={m.memberId} className="border-b border-border/40 last:border-0">
                      <td className="py-2 pr-4">
                        <p className="font-medium">{m.name}</p>
                        <p className="text-xs text-muted-foreground">{m.company}</p>
                      </td>
                      <td className={cn("py-2 pr-4 tabular-nums")}>{m.oneToOnes}</td>
                      <td className="py-2 pr-4 tabular-nums">{m.referralsGiven}</td>
                      <td className="py-2 pr-4 tabular-nums">{m.referralsReceived}</td>
                      <td className="py-2 pr-4 tabular-nums">{m.visitorsInvited}</td>
                      <td className="py-2 pr-4 tabular-nums">{m.revenueGenerated.toLocaleString()}</td>
                      <td className="py-2 tabular-nums">{m.attendanceRate}%</td>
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
