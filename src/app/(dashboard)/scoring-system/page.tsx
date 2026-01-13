"use client";

import { useChapterContext } from "@/contexts/ChapterContext";
import { useChapterScoringRules } from "@/hooks/useScoringRules";
import { ScoringRulesDisplay } from "@/components/dashboard/ScoringRulesDisplay";
import { AlertCircle, Loader2, BookOpen } from "lucide-react";

export default function ScoringSystemPage() {
  const { selectedChapterId: chapterId, selectedChapter, isSuperAdmin } = useChapterContext();

  const { data, isLoading, error } = useChapterScoringRules(chapterId);

  if (!chapterId) {
    return (
      <div className="flex flex-col items-center justify-center py-12">
        <AlertCircle className="h-12 w-12 text-yellow-500 mb-4" aria-hidden="true" />
        <h2 className="text-xl font-semibold mb-2">No Chapter Selected</h2>
        <p className="text-gray-500">Please select a chapter to view scoring rules.</p>
      </div>
    );
  }

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-12">
        <Loader2 className="h-8 w-8 animate-spin text-gray-400" aria-hidden="true" />
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="flex flex-col items-center justify-center py-12">
        <AlertCircle className="h-12 w-12 text-red-500 mb-4" aria-hidden="true" />
        <h2 className="text-xl font-semibold mb-2">Error Loading Rules</h2>
        <p className="text-gray-500">Failed to load scoring rules. Please try again.</p>
      </div>
    );
  }

  return (
    <div>
      <div className="flex items-center justify-between mb-4">
        <div className="flex items-center gap-3">
          <div className="p-2 bg-purple-100 rounded-lg">
            <BookOpen className="h-6 w-6 text-purple-600" aria-hidden="true" />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-gray-900 dark:text-white">Scoring System</h1>
            <p className="text-gray-500">
              {data.data.isCustom
                ? "Custom scoring rules for this chapter"
                : "Using global default scoring rules"}
            </p>
          </div>
        </div>

        {isSuperAdmin && !data.data.isCustom && (
          <p className="text-sm text-gray-500 bg-gray-100 px-3 py-1 rounded">
            Super Admin can customize rules via Admin panel
          </p>
        )}
      </div>

      <ScoringRulesDisplay
        rules={data.data.rules}
        totalScoreThresholds={data.data.totalScoreThresholds}
        isCustom={data.data.isCustom}
        chapterName={selectedChapter?.name}
      />

      {/* Info about scoring */}
      <div className="mt-8 bg-blue-50 border border-blue-200 rounded-lg p-4">
        <h3 className="font-medium text-blue-800 mb-2">How Scoring Works</h3>
        <ul className="text-sm text-blue-700 space-y-1">
          <li>
            • <strong>Weekly metrics</strong> (Attendance, 1-2-1s, CEUs, Referrals) are calculated as per-week averages based on the reporting period.
          </li>
          <li>
            • <strong>Rolling 6-month metrics</strong> (Visitors, TYFCB, Sponsors) accumulate over the past 6 months.
          </li>
          <li>
            • <strong>TYFCB Ratio</strong> = Total TYFCB Value ÷ Chapter Membership Fee
          </li>
          <li>
            • Each metric is scored against thresholds, and scores are summed for the total (max 100).
          </li>
          <li>
            • The total score determines the color status: Green (≥70), Yellow (≥50), Orange (≥30), Red (&lt;30).
          </li>
        </ul>
      </div>
    </div>
  );
}
