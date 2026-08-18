"use client";

import { useChapterContext } from "@/contexts/ChapterContext";
import { AlertCircle } from "lucide-react";
import { MeetingScriptsPanel } from "@/components/president/MeetingScriptsPanel";
import { PresidentTodoPanel } from "@/components/president/PresidentTodoPanel";
import { usePresidentTodos } from "@/hooks/usePresidentDashboard";

export default function PresidentDashboardPage() {
  const { selectedChapterId: chapterId } = useChapterContext();
  // Shares the ["president-todos", chapterId] cache with PresidentTodoPanel —
  // one network request drives both the page-level canManage gate and the panel.
  const { data } = usePresidentTodos(chapterId ?? null);
  const canManage = data?.canManage ?? false;

  if (!chapterId) {
    return (
      <div className="flex flex-col items-center justify-center py-12">
        <AlertCircle className="h-12 w-12 text-status-warning-text mb-4" aria-hidden="true" />
        <h2 className="text-xl font-semibold mb-2">No Chapter Selected</h2>
        <p className="text-muted-foreground">
          Please select a chapter to view the President Dashboard.
        </p>
      </div>
    );
  }

  return (
    <div>
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-foreground">President Dashboard</h1>
        <p className="text-muted-foreground mt-1">
          Meeting scripts and the to-do list shared with the chapter.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
        {canManage ? (
          <MeetingScriptsPanel chapterId={chapterId} />
        ) : (
          <div className="rounded-lg border border-dashed border-border p-6 text-center text-sm text-muted-foreground">
            Meeting scripts are visible to role holders only.
          </div>
        )}
        <PresidentTodoPanel chapterId={chapterId} />
      </div>
    </div>
  );
}
