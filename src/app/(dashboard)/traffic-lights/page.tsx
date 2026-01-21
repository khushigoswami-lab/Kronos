"use client";

import { useState, useEffect, Suspense } from "react";
import dynamic from "next/dynamic";
import { useChapterContext } from "@/contexts/ChapterContext";
import { useDateRange } from "@/hooks/useDateRange";
import { useDataRange } from "@/hooks/useDataRange";
import { useTrafficLights } from "@/hooks/useTrafficLights";
import { TrafficLightsTable } from "@/components/dashboard/TrafficLightsTable";
import type { MemberDetail } from "@/components/dashboard/MemberDetailModal";
import { DateRangeFilter } from "@/components/dashboard/DateRangeFilter";
import { SummaryCards } from "@/components/dashboard/SummaryCards";
import { ExportMenu } from "@/components/dashboard/ExportMenu";
import { Button } from "@/components/ui/button";
import { AlertCircle, RefreshCw, ChevronLeft, ChevronRight } from "lucide-react";

// Lazy load the modal - it's not needed on initial render
const MemberDetailModal = dynamic(
  () => import("@/components/dashboard/MemberDetailModal").then(mod => ({ default: mod.MemberDetailModal })),
  { ssr: false }
);

function TrafficLightsContent() {
  const { selectedChapterId, selectedChapter } = useChapterContext();
  const [sortBy, setSortBy] = useState("totalScore");
  const [sortOrder, setSortOrder] = useState<"asc" | "desc">("desc");
  const [page, setPage] = useState(1);
  const [limit] = useState(25);
  const [selectedMemberId, setSelectedMemberId] = useState<string | null>(null);
  const [hasAppliedSmartDefaults, setHasAppliedSmartDefaults] = useState(false);

  // Get available data range for smart defaults
  const { data: dataRangeInfo } = useDataRange(selectedChapterId);

  const {
    dateRange,
    preset,
    setPreset,
    setCustomRange,
    getAvailableMonths,
  } = useDateRange({
    defaultPreset: "last_6_months",
    persistToUrl: true,
    persistToLocalStorage: true,
    localStorageKey: `tlr-date-range-${selectedChapterId}`,
  });

  // Apply smart defaults if date range ends after latest available data
  useEffect(() => {
    if (
      dataRangeInfo?.recommended?.startMonth &&
      dataRangeInfo?.recommended?.endMonth &&
      !hasAppliedSmartDefaults
    ) {
      // Check if current date range ends after latest data
      const latestDataMonth = dataRangeInfo.latestMonth;
      if (latestDataMonth && dateRange.endMonth > latestDataMonth) {
        // Apply smart defaults to show data that actually exists
        setCustomRange(
          dataRangeInfo.recommended.startMonth,
          dataRangeInfo.recommended.endMonth
        );
      }
      setHasAppliedSmartDefaults(true);
    }
  }, [dataRangeInfo, dateRange.endMonth, hasAppliedSmartDefaults, setCustomRange]);

  const { data, isLoading, error, refetch } = useTrafficLights({
    chapterId: selectedChapterId,
    startMonth: dateRange.startMonth,
    endMonth: dateRange.endMonth,
    sortBy,
    sortOrder,
    page,
    limit,
  });

  const handleSort = (newSortBy: string, newSortOrder: "asc" | "desc") => {
    setSortBy(newSortBy);
    setSortOrder(newSortOrder);
    setPage(1); // Reset to first page when sorting changes
  };

  const handleRowClick = (memberId: string) => {
    setSelectedMemberId(memberId);
  };

  const handleCloseModal = () => {
    setSelectedMemberId(null);
  };

  // Get selected member data for modal
  const selectedMember = data?.data.members.find(
    (m) => m.memberId === selectedMemberId
  ) as MemberDetail | undefined;

  if (!selectedChapterId) {
    return (
      <div className="flex flex-col items-center justify-center py-12">
        <AlertCircle className="h-12 w-12 text-yellow-500 mb-4" />
        <h2 className="text-xl font-semibold mb-2">No Chapter Selected</h2>
        <p className="text-gray-500">Please select a chapter to view the Traffic Lights report.</p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <h1 className="text-2xl font-bold text-gray-900 dark:text-white">Traffic Lights Report</h1>

        <div className="flex flex-wrap items-center gap-2">
          <DateRangeFilter
            dateRange={dateRange}
            preset={preset}
            onPresetChange={setPreset}
            onCustomRangeChange={setCustomRange}
            availableMonths={getAvailableMonths(24)}
          />
          <div className="flex items-center gap-2">
            <ExportMenu
              members={data?.data.members || []}
              chapterName={selectedChapter?.name}
              startMonth={dateRange.startMonth}
              endMonth={dateRange.endMonth}
              disabled={isLoading}
            />
            <Button
              variant="outline"
              size="icon"
              onClick={() => refetch()}
              disabled={isLoading}
            >
              <RefreshCw className={`h-4 w-4 ${isLoading ? "animate-spin" : ""}`} />
            </Button>
          </div>
        </div>
      </div>

      {/* Error State */}
      {error && (
        <div className="bg-red-50 border border-red-200 rounded-lg p-4 flex items-center gap-3">
          <AlertCircle className="h-5 w-5 text-red-500 flex-shrink-0" />
          <div className="flex-1">
            <p className="text-red-800 font-medium">Error loading data</p>
            <p className="text-red-600 text-sm">{error.message}</p>
          </div>
          <Button variant="outline" size="sm" onClick={() => refetch()}>
            Retry
          </Button>
        </div>
      )}

      {/* Summary Cards */}
      <SummaryCards
        totalMembers={data?.data.summary.totalMembers || 0}
        greenCount={data?.data.summary.greenCount || 0}
        amberCount={data?.data.summary.amberCount || 0}
        redCount={data?.data.summary.redCount || 0}
        greyCount={data?.data.summary.greyCount || 0}
        averageScore={data?.data.summary.averageScore || 0}
        isLoading={isLoading}
      />

      {/* Table */}
      <TrafficLightsTable
        members={data?.data.members || []}
        sortBy={sortBy}
        sortOrder={sortOrder}
        onSort={handleSort}
        onRowClick={handleRowClick}
        isLoading={isLoading}
      />

      {/* Pagination */}
      {data && data.data.pagination.totalPages > 1 && (
        <div className="flex flex-col sm:flex-row items-center justify-between gap-3">
          <p className="text-sm text-muted-foreground text-center sm:text-left">
            Showing {(page - 1) * limit + 1} to{" "}
            {Math.min(page * limit, data.data.pagination.total)} of{" "}
            {data.data.pagination.total} members
          </p>
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              disabled={page === 1 || isLoading}
            >
              <ChevronLeft className="h-4 w-4" />
              <span className="hidden sm:inline">Previous</span>
            </Button>
            <span className="text-sm px-2">
              {page} / {data.data.pagination.totalPages}
            </span>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setPage((p) => p + 1)}
              disabled={page >= data.data.pagination.totalPages || isLoading}
            >
              <span className="hidden sm:inline">Next</span>
              <ChevronRight className="h-4 w-4" />
            </Button>
          </div>
        </div>
      )}

      {/* Member Detail Modal */}
      <MemberDetailModal
        member={selectedMember || null}
        open={!!selectedMemberId}
        onClose={handleCloseModal}
      />
    </div>
  );
}

export default function TrafficLightsPage() {
  return (
    <Suspense fallback={<TrafficLightsPageSkeleton />}>
      <TrafficLightsContent />
    </Suspense>
  );
}

function TrafficLightsPageSkeleton() {
  return (
    <div className="space-y-6">
      <div className="h-10 w-64 bg-gray-200 rounded animate-pulse" />
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="h-24 bg-gray-100 rounded-lg animate-pulse" />
        ))}
      </div>
      <div className="h-96 bg-gray-100 rounded-lg animate-pulse" />
    </div>
  );
}
