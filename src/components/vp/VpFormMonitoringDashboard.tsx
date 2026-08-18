"use client";

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Loader2, FileText, CheckCircle2, Clock, AlertTriangle, Percent, UserX } from "lucide-react";
import { cn } from "@/lib/utils";
import { useFormMonitoring } from "@/hooks/useFormMonitoring";

const FIELD_LABELS: Record<string, string> = {
  displayFirstName: "First name",
  displayLastName: "Last name",
  companyName: "Company",
  presentingCategory: "Presenting category",
};

export function VpFormMonitoringDashboard({ chapterId }: { chapterId: string }) {
  const { data, isLoading, isError } = useFormMonitoring(chapterId);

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
            Could not load form monitoring data.
          </p>
        </CardContent>
      </Card>
    );
  }

  const { metrics, missingDataMembers, nameMismatchMembers } = data;

  const statCards = [
    { label: "Forms Sent", value: metrics.totalFormsSent, icon: FileText, tone: "text-foreground" },
    { label: "Forms Completed", value: metrics.totalFormsCompleted, icon: CheckCircle2, tone: "text-emerald-600 dark:text-emerald-400" },
    { label: "Pending Forms", value: metrics.pendingForms, icon: Clock, tone: "text-amber-600 dark:text-amber-400" },
    { label: "Missing Data", value: metrics.missingDataRecords, icon: AlertTriangle, tone: "text-red-600 dark:text-red-400" },
    { label: "Completion", value: `${metrics.submissionCompletionPercent}%`, icon: Percent, tone: "text-blue-600 dark:text-blue-400" },
    { label: "Name Mismatches", value: metrics.nameMismatchCount, icon: UserX, tone: "text-orange-600 dark:text-orange-400" },
  ];

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-3">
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

      {nameMismatchMembers.length > 0 && (
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-sm">Names Not Matching BNI Database</CardTitle>
            <CardDescription>
              Display names that differ from the member&apos;s BNI roster name — review before approving.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-2">
            {nameMismatchMembers.map((m) => (
              <div
                key={m.memberId}
                className="flex items-center justify-between gap-2 rounded-md border border-border/60 px-3 py-2"
              >
                <div className="min-w-0">
                  <p className="text-sm font-medium truncate">{m.name}</p>
                  <p className="text-xs text-muted-foreground truncate">{m.company}</p>
                </div>
                <div className="text-right shrink-0">
                  <Badge variant="outline" className="text-xs font-normal">
                    BNI: {m.bniName}
                  </Badge>
                  <p className="text-xs text-destructive mt-1">Display: {m.displayName}</p>
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      {missingDataMembers.length > 0 && (
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-sm">Missing Data Records</CardTitle>
            <CardDescription>
              Members with profile links who haven&apos;t completed required fields.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-2">
            {missingDataMembers.map((m) => (
              <div
                key={m.memberId}
                className="flex items-center justify-between gap-2 rounded-md border border-border/60 px-3 py-2"
              >
                <div className="min-w-0">
                  <p className="text-sm font-medium truncate">{m.name}</p>
                  <p className="text-xs text-muted-foreground truncate">{m.company}</p>
                </div>
                <div className="flex flex-wrap gap-1 justify-end shrink-0">
                  {m.missingFields.map((f) => (
                    <Badge key={f} variant="secondary" className="text-xs">
                      {FIELD_LABELS[f] ?? f}
                    </Badge>
                  ))}
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
