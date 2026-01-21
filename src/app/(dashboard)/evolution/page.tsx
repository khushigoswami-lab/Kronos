"use client";

import dynamic from "next/dynamic";
import { useChapterContext } from "@/contexts/ChapterContext";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

// Lazy load the heavy EvolutionGrid component
const EvolutionGrid = dynamic(
  () => import("@/components/dashboard/EvolutionGrid").then(mod => ({ default: mod.EvolutionGrid })),
  {
    loading: () => (
      <Card>
        <div className="p-6 space-y-4">
          <div className="flex justify-between">
            <Skeleton className="h-6 w-40" />
            <div className="flex gap-2">
              <Skeleton className="h-9 w-24" />
              <Skeleton className="h-9 w-28" />
            </div>
          </div>
          <div className="space-y-3">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="flex items-center gap-2">
                <Skeleton className="h-10 w-[180px]" />
                <Skeleton className="h-10 w-12" />
                {Array.from({ length: 6 }).map((_, j) => (
                  <Skeleton key={j} className="h-10 w-10" />
                ))}
              </div>
            ))}
          </div>
        </div>
      </Card>
    ),
    ssr: false, // Disable SSR for this component since it's client-heavy
  }
);

export default function EvolutionPage() {
  const { selectedChapterId, isLoading, selectedChapter } = useChapterContext();

  if (isLoading) {
    return (
      <div className="space-y-4">
        <h1 className="text-2xl font-bold text-gray-900 dark:text-white">Evolution Report</h1>
        <div className="animate-pulse space-y-4">
          <div className="h-12 bg-muted rounded-lg w-48" />
          <div className="h-96 bg-muted rounded-lg" />
        </div>
      </div>
    );
  }

  if (!selectedChapterId) {
    return (
      <div className="space-y-4">
        <h1 className="text-2xl font-bold text-gray-900 dark:text-white">Evolution Report</h1>
        <Card>
          <CardContent className="py-8">
            <div className="text-center text-muted-foreground">
              Please select a chapter to view the evolution report.
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-bold text-gray-900 dark:text-white">Evolution Report</h1>
        {selectedChapter && (
          <p className="text-muted-foreground">
            Month-over-month score trends for {selectedChapter.name}
          </p>
        )}
      </div>

      <EvolutionGrid chapterId={selectedChapterId} />
    </div>
  );
}
