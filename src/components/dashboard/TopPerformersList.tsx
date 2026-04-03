"use client";

import Link from "next/link";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Trophy } from "lucide-react";
import type { TopPerformer } from "@/hooks/useSummary";

interface TopPerformersListProps {
  performers: TopPerformer[];
  title?: string;
}

export function TopPerformersList({
  performers,
  title = "Top Performers",
}: TopPerformersListProps) {
  if (performers.length === 0) {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Trophy className="h-5 w-5 text-status-warning-text" />
            {title}
          </CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-muted-foreground text-sm text-center py-4">
            No data available
          </p>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Trophy className="h-5 w-5 text-status-warning-text" />
          {title}
        </CardTitle>
      </CardHeader>
      <CardContent>
        <div className="space-y-3">
          {performers.map((performer, index) => (
            <Link
              key={performer.memberId}
              href={`/members/${performer.memberId}`}
              className="flex items-center gap-3 p-2 rounded-lg hover:bg-muted transition-colors"
            >
              <div
                className="flex items-center justify-center w-8 h-8 rounded-full text-sm font-bold"
                style={{
                  backgroundColor:
                    index === 0
                      ? "var(--rank-gold)"
                      : index === 1
                      ? "var(--rank-silver)"
                      : index === 2
                      ? "var(--rank-bronze)"
                      : "var(--border)",
                  color: index < 3 ? "var(--foreground)" : "var(--muted-foreground)",
                }}
              >
                {index + 1}
              </div>
              <div className="flex-1 min-w-0">
                <p className="font-medium text-sm truncate">{performer.name}</p>
                {performer.company && performer.company !== "TBD" && (
                  <p className="text-xs text-muted-foreground truncate">
                    {performer.company}
                  </p>
                )}
              </div>
              <div className="flex items-center gap-2">
                <span
                  className="text-lg font-bold"
                  style={{ color: performer.color }}
                >
                  {performer.totalScore}
                </span>
              </div>
            </Link>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}
