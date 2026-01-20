"use client";

import Link from "next/link";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { TrendingUp, ArrowRight } from "lucide-react";
import type { MostImproved } from "@/hooks/useSummary";

interface MostImprovedCardProps {
  members: MostImproved[];
  title?: string;
}

export function MostImprovedCard({
  members,
  title = "Most Improved",
}: MostImprovedCardProps) {
  if (members.length === 0) {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <TrendingUp className="h-5 w-5 text-green-500" />
            {title}
          </CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-muted-foreground text-sm text-center py-4">
            No improvement data available yet
          </p>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <TrendingUp className="h-5 w-5 text-green-500" />
          {title}
        </CardTitle>
      </CardHeader>
      <CardContent>
        <div className="space-y-4">
          {members.map((member, index) => (
            <Link
              key={member.memberId}
              href={`/members/${member.memberId}`}
              className="flex items-center gap-3 p-3 rounded-lg border bg-green-50 dark:bg-green-950 border-green-200 dark:border-green-800 hover:bg-green-100 dark:hover:bg-green-900 transition-colors"
            >
              <div className="flex items-center justify-center w-8 h-8 rounded-full bg-green-500 text-white text-sm font-bold">
                {index + 1}
              </div>
              <div className="flex-1 min-w-0">
                <p className="font-medium text-sm truncate text-gray-900 dark:text-gray-100">{member.name}</p>
                {member.company && member.company !== "TBD" && (
                  <p className="text-xs text-muted-foreground truncate">
                    {member.company}
                  </p>
                )}
              </div>
              <div className="flex items-center gap-2 text-sm">
                <span className="text-muted-foreground">{member.previousScore}</span>
                <ArrowRight className="h-4 w-4 text-green-600 dark:text-green-400" />
                <span className="font-bold text-green-600 dark:text-green-400">{member.currentScore}</span>
                <span className="text-green-600 dark:text-green-400 text-xs font-medium">
                  (+{member.improvement.toFixed(0)})
                </span>
              </div>
            </Link>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}
