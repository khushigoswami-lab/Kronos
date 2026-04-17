"use client";

import { useMemo, useState } from "react";
import { AlertTriangle, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { SlideHealthRow, SlideHealthStatus } from "@/lib/ppt/slide-health";

interface SlideHealthBannerProps {
  rows: SlideHealthRow[];
  onScrollToFirst: () => void;
}

const STATUS_LABELS: Record<Exclude<SlideHealthStatus, "OK">, string> = {
  UNMAPPED: "unmapped",
  EMPTY_ROLE: "empty role",
  NO_DATA: "no data",
  CONFLICT: "conflict",
  INVALID_MAPPING: "invalid",
};

const STATUS_ORDER: Array<Exclude<SlideHealthStatus, "OK">> = [
  "CONFLICT",
  "INVALID_MAPPING",
  "UNMAPPED",
  "EMPTY_ROLE",
  "NO_DATA",
];

function pluralize(count: number, singular: string): string {
  if (singular === "no data" || singular === "invalid") return `${count} ${singular}`;
  return count === 1 ? `${count} ${singular}` : `${count} ${singular}s`;
}

export function SlideHealthBanner({ rows, onScrollToFirst }: SlideHealthBannerProps) {
  const [dismissed, setDismissed] = useState(false);

  const { total, breakdown } = useMemo(() => {
    const counts = new Map<Exclude<SlideHealthStatus, "OK">, number>();
    let t = 0;
    for (const row of rows) {
      if (row.status === "OK") continue;
      const key = row.status as Exclude<SlideHealthStatus, "OK">;
      counts.set(key, (counts.get(key) ?? 0) + 1);
      t += 1;
    }
    const parts = STATUS_ORDER
      .filter((s) => counts.has(s))
      .map((s) => pluralize(counts.get(s)!, STATUS_LABELS[s]));
    return { total: t, breakdown: parts };
  }, [rows]);

  if (total === 0 || dismissed) return null;

  const headline = `${total} ${total === 1 ? "slide needs" : "slides need"} attention`;

  return (
    <div
      role="status"
      className="bg-amber-500/5 border border-amber-500/20 rounded-lg px-4 py-3 text-sm flex items-start gap-3"
    >
      <AlertTriangle
        className="h-4 w-4 mt-0.5 shrink-0 text-amber-600 dark:text-amber-400"
        aria-hidden="true"
      />
      <div className="flex-1 min-w-0">
        <div className="font-medium text-foreground">{headline}</div>
        {breakdown.length > 0 && (
          <div className="text-xs text-muted-foreground mt-0.5">
            {breakdown.join(" · ")}
          </div>
        )}
      </div>
      <div className="flex items-center gap-1 shrink-0">
        <Button
          variant="ghost"
          size="sm"
          onClick={onScrollToFirst}
          className="h-7 text-xs text-amber-700 hover:text-amber-800 dark:text-amber-400 dark:hover:text-amber-300"
        >
          Scroll to first <span aria-hidden="true" className="ml-1">→</span>
        </Button>
        <Button
          variant="ghost"
          size="icon"
          onClick={() => setDismissed(true)}
          aria-label="Dismiss"
          className="h-7 w-7"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </Button>
      </div>
    </div>
  );
}
