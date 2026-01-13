"use client";

import { useChapterContext } from "@/contexts/ChapterContext";
import { EvolutionGrid } from "@/components/dashboard/EvolutionGrid";
import { Card, CardContent } from "@/components/ui/card";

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
