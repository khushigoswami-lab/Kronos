"use client";

import Link from "next/link";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { AlertTriangle, TrendingDown } from "lucide-react";
import type { NeedsAttention } from "@/hooks/useSummary";

interface NeedsAttentionListProps {
  members: NeedsAttention[];
  title?: string;
}

export function NeedsAttentionList({
  members,
  title = "Needs Attention",
}: NeedsAttentionListProps) {
  if (members.length === 0) {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <AlertTriangle className="h-5 w-5 text-status-warning-text" />
            {title}
          </CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-muted-foreground text-sm text-center py-4">
            All members are performing well
          </p>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <AlertTriangle className="h-5 w-5 text-status-warning-text" />
          {title}
        </CardTitle>
      </CardHeader>
      <CardContent>
        <div className="space-y-3">
          {members.map((member) => (
            <Link
              key={member.memberId}
              href={`/members/${member.memberId}`}
              className="flex items-center gap-3 p-2 rounded-lg hover:bg-muted transition-colors"
            >
              <div
                className="w-2 h-10 rounded"
                style={{ backgroundColor: member.color }}
              />
              <div className="flex-1 min-w-0">
                <p className="font-medium text-sm truncate">{member.name}</p>
                {member.company && member.company !== "TBD" && (
                  <p className="text-xs text-muted-foreground truncate">
                    {member.company}
                  </p>
                )}
              </div>
              <div className="flex items-center gap-2">
                <span
                  className="text-lg font-bold"
                  style={{ color: member.color }}
                >
                  {member.totalScore}
                </span>
                {member.issue === "low" ? (
                  <Badge variant="destructive" className="text-xs">
                    Low
                  </Badge>
                ) : (
                  <Badge variant="secondary" className="text-xs flex items-center gap-1">
                    <TrendingDown className="h-3 w-3" />
                    Declining
                  </Badge>
                )}
              </div>
            </Link>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}
