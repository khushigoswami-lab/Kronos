"use client";

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { useChapterContext } from "@/contexts/ChapterContext";
import { useChapterScoringRules } from "@/hooks/useScoringRules";
import { ScoringRulesDisplay } from "@/components/dashboard/ScoringRulesDisplay";
import { Loader2, Settings } from "lucide-react";

export function ScoringRulesTab() {
  const { selectedChapterId, selectedChapter, isLoading: isChapterLoading, isSuperAdmin } = useChapterContext();
  const { data, isLoading, error } = useChapterScoringRules(selectedChapterId || "");

  if (isChapterLoading) {
    return (
      <div className="flex items-center justify-center py-12">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (!selectedChapterId) {
    return (
      <Card>
        <CardContent className="py-8">
          <p className="text-muted-foreground text-center">
            {isSuperAdmin
              ? "Please select a chapter to view its scoring rules"
              : "No chapter assigned"}
          </p>
        </CardContent>
      </Card>
    );
  }

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-12">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (error || !data?.data) {
    return (
      <Card>
        <CardContent className="py-8">
          <p className="text-destructive text-center">Failed to load scoring rules</p>
        </CardContent>
      </Card>
    );
  }

  const { rules, totalScoreThresholds, isCustom } = data.data;

  return (
    <div className="space-y-6">
      {/* Header Card */}
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="p-2 bg-status-info rounded-lg">
                <Settings className="h-5 w-5 text-status-info-text" />
              </div>
              <div>
                <CardTitle>Scoring Rules</CardTitle>
                <CardDescription>
                  {selectedChapter?.name || "Chapter"} scoring configuration
                </CardDescription>
              </div>
            </div>
            <Badge variant={isCustom ? "default" : "secondary"}>
              {isCustom ? "Custom Rules" : "Global Defaults"}
            </Badge>
          </div>
        </CardHeader>
        <CardContent>
          {isCustom ? (
            <p className="text-sm text-muted-foreground">
              This chapter uses custom scoring rules that may differ from the global defaults.
            </p>
          ) : (
            <p className="text-sm text-muted-foreground">
              This chapter uses the global default scoring rules. Super admins can configure
              custom rules for this chapter in the Admin panel.
            </p>
          )}

          {isSuperAdmin && (
            <p className="text-sm text-muted-foreground mt-2">
              To edit scoring rules, go to{" "}
              <a
                href={`/admin/chapters/${selectedChapterId}`}
                className="text-primary hover:underline"
              >
                Admin → Chapters → {selectedChapter?.name}
              </a>
            </p>
          )}
        </CardContent>
      </Card>

      {/* Scoring Rules Display */}
      <ScoringRulesDisplay
        rules={rules}
        totalScoreThresholds={totalScoreThresholds}
        isCustom={isCustom}
        chapterName={selectedChapter?.name}
      />
    </div>
  );
}
