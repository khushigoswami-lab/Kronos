"use client";

import { useState, useEffect, useMemo, Suspense } from "react";
import dynamic from "next/dynamic";
import { useChapterContext } from "@/contexts/ChapterContext";
import { useDataRange } from "@/hooks/useDataRange";
import { useTrafficLights } from "@/hooks/useTrafficLights";
import { TrafficLightsTable } from "@/components/dashboard/TrafficLightsTable";
import { SummaryCards } from "@/components/dashboard/SummaryCards";
import { TrafficLightsHeaderStats } from "@/components/dashboard/TrafficLightsHeaderStats";
import { AutofetchBadge } from "@/components/bni-automation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  AlertCircle,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Link2,
  Radio,
  Search,
  Share2,
  X,
} from "lucide-react";
import { PeriodSelector } from "@/components/scorecard/PeriodSelector";
import { buildPeriodEntries } from "@/lib/utils/period-utils";
import { PeriodTransitionBanner } from "@/components/scorecard/PeriodTransitionBanner";
import { InProgressBadge } from "@/components/scorecard/InProgressBadge";
import { usePeriodTransition } from "@/hooks/usePeriodTransition";
import { getCurrentPeriodMonth } from "@/lib/utils/current-period";
import { HeaderToolbar } from "@/contexts/HeaderToolbarContext";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

function formatMonth(yyyyMm: string): string {
  const [y, m] = yyyyMm.split("-").map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString("en-US", { month: "short", year: "numeric" });
}

function monthMinus(yyyyMm: string, months: number): string {
  const [y, m] = yyyyMm.split("-").map(Number);
  const d = new Date(y, m - 1 - months, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

// Lazy load the modal - it's not needed on initial render
const MemberImprovementModal = dynamic(
  () => import("@/components/dashboard/MemberImprovementModal").then(mod => ({ default: mod.MemberImprovementModal })),
  { ssr: false }
);

function TrafficLightsContent() {
  const { selectedChapterId, selectedChapter } = useChapterContext();
  const [sortBy, setSortBy] = useState("totalScore");
  const [sortOrder, setSortOrder] = useState<"asc" | "desc">("desc");
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(25);
  const [selectedMemberId, setSelectedMemberId] = useState<string | null>(null);
  const [liveMode, setLiveMode] = useState(false);
  const [countdown, setCountdown] = useState(30);
  const [search, setSearch] = useState("");
  const [shareOpen, setShareOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const LIVE_INTERVAL = 30_000; // 30 seconds

  const publicScoreboardUrl = useMemo(() => {
    if (typeof window === "undefined") return "";
    const slug = selectedChapter?.slug;
    if (!slug) return "";
    return `${window.location.origin}/public/${slug}`;
  }, [selectedChapter?.slug]);

  const publicPin = useMemo(() => {
    const settings = selectedChapter?.settings;
    if (settings && typeof settings === "object" && "publicPin" in settings) {
      const pin = String((settings as Record<string, unknown>).publicPin ?? "").trim();
      return pin || null;
    }
    return null;
  }, [selectedChapter?.settings]);

  // R15 MR-D — meeting-day-aware "current period" (NOT naive calendar month).
  const currentPeriodMonth = useMemo(() => {
    if (selectedChapter) {
      return getCurrentPeriodMonth(
        new Date(),
        selectedChapter.meetingDay,
        selectedChapter.timezone,
        selectedChapter.slipCutoffTimeOfDay,
      );
    }
    // Fallback if no chapter loaded yet: naive calendar month.
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
  }, [selectedChapter]);

  // Get available data range (used to gate Past/Current selector entries)
  const { data: dataRangeInfo } = useDataRange(selectedChapterId);

  // R15 MR-D — user-selected period anchors the 3-entry dropdown.
  const [selectedEndMonth, setSelectedEndMonth] = useState<string | null>(null);
  const effectiveEndMonth = selectedEndMonth
    ?? dataRangeInfo?.latestMonth
    ?? currentPeriodMonth;

  const startMonth = monthMinus(effectiveEndMonth, 5);
  const endMonth = effectiveEndMonth;
  const dateRange = { startMonth, endMonth };

  // Detect period rollover for the transition banner.
  const { previousPeriod, shouldShow: showBanner, dismiss: dismissBanner } =
    usePeriodTransition(currentPeriodMonth);

  // Build the 3-entry dropdown; flag past as disabled if no data exists for it.
  const periodEntries = useMemo(() => {
    return buildPeriodEntries(currentPeriodMonth, {
      pastDisabled: dataRangeInfo?.earliestMonth
        ? monthMinus(currentPeriodMonth, 1) < dataRangeInfo.earliestMonth
        : false,
    });
  }, [currentPeriodMonth, dataRangeInfo?.earliestMonth]);

  // Countdown ticker for live mode
  useEffect(() => {
    if (!liveMode) {
      setCountdown(30);
      return;
    }
    setCountdown(30);
    const tick = setInterval(() => {
      setCountdown((c) => {
        if (c <= 1) return 30;
        return c - 1;
      });
    }, 1000);
    return () => clearInterval(tick);
  }, [liveMode]);

  // When searching, load the API max page size so client filter covers more members.
  // Traffic-lights API enforces limit.max(100) — exceeding that returns Validation error.
  const effectiveLimit = search.trim() ? 100 : limit;
  const effectivePage = search.trim() ? 1 : page;

  const { data, isLoading, error, refetch } = useTrafficLights({
    chapterId: selectedChapterId,
    startMonth: dateRange.startMonth,
    endMonth: dateRange.endMonth,
    sortBy,
    sortOrder,
    page: effectivePage,
    limit: effectiveLimit,
    refetchInterval: liveMode ? LIVE_INTERVAL : false,
  });

  const filteredMembers = useMemo(() => {
    const members = data?.data.members || [];
    const q = search.trim().toLowerCase();
    if (!q) return members;
    return members.filter((m) => {
      const name = m.memberName?.toLowerCase() ?? "";
      const company = m.company?.toLowerCase() ?? "";
      return name.includes(q) || company.includes(q);
    });
  }, [data?.data.members, search]);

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

  async function handleCopyPublicLink() {
    if (!publicScoreboardUrl) {
      toast.error("Public scoreboard link is not available yet.");
      return;
    }
    try {
      await navigator.clipboard.writeText(publicScoreboardUrl);
      setCopied(true);
      toast.success("Public link copied");
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error("Could not copy link");
    }
  }

  // Get selected member data for modal
  const selectedMember = (data?.data.members || []).find(
    (m) => m.memberId === selectedMemberId
  );

  if (!selectedChapterId) {
    return (
      <div className="flex flex-col items-center justify-center py-12">
        <AlertCircle className="h-12 w-12 text-status-warning-text mb-4" />
        <h2 className="text-xl font-semibold mb-2">No Chapter Selected</h2>
        <p className="text-muted-foreground">Please select a chapter to view the Traffic Lights report.</p>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {/* Desktop: stats + period live in the chrome header */}
      <div className="hidden sm:block">
        <HeaderToolbar>
          <div className="flex items-center gap-2 w-full min-w-0">
            <TrafficLightsHeaderStats
              totalMembers={data?.data.summary.totalMembers || 0}
              averageScore={data?.data.summary.averageScore || 0}
              isLoading={isLoading}
            />
            <div className="h-5 w-px bg-border shrink-0" aria-hidden="true" />
            <PeriodSelector
              entries={periodEntries}
              value={effectiveEndMonth}
              onChange={(endMonth) => {
                setSelectedEndMonth(endMonth);
                setPage(1);
              }}
              className="w-auto flex-1 min-w-0 sm:flex-none sm:w-[280px]"
            />
            {effectiveEndMonth === currentPeriodMonth && (
              <InProgressBadge className="hidden md:inline-flex shrink-0" />
            )}
            <span className="text-xs text-muted-foreground whitespace-nowrap hidden xl:inline shrink-0">
              Score as of {formatMonth(endMonth)}
            </span>
            <div className="flex items-center gap-2 ml-auto shrink-0">
              <AutofetchBadge chapterId={selectedChapterId} />
              <Button
                variant="outline"
                size="sm"
                onClick={() => setShareOpen(true)}
                className="gap-1.5 h-8 px-2.5"
              >
                <Share2 className="h-3.5 w-3.5" />
                <span className="hidden lg:inline">Share with your members</span>
                <span className="lg:hidden">Share</span>
              </Button>
              <Button
                variant={liveMode ? "default" : "outline"}
                size="sm"
                onClick={() => setLiveMode((v) => !v)}
                className={liveMode ? "bg-green-600 hover:bg-green-700 text-white gap-1.5 h-8 px-2.5" : "gap-1.5 h-8 px-2.5"}
              >
                <Radio className={`h-3.5 w-3.5 ${liveMode ? "animate-pulse" : ""}`} />
                {liveMode ? `Live (${countdown}s)` : "Live"}
              </Button>
            </div>
          </div>
        </HeaderToolbar>
      </div>

      {/* Mobile: keep chrome header clean — tools live in the page body */}
      <div className="sm:hidden space-y-2">
        <TrafficLightsHeaderStats
          totalMembers={data?.data.summary.totalMembers || 0}
          averageScore={data?.data.summary.averageScore || 0}
          isLoading={isLoading}
        />
        <div className="flex items-center gap-2 min-w-0">
          <PeriodSelector
            entries={periodEntries}
            value={effectiveEndMonth}
            onChange={(endMonth) => {
              setSelectedEndMonth(endMonth);
              setPage(1);
            }}
            className="w-auto flex-1 min-w-0 h-10"
          />
          <Button
            variant="outline"
            size="sm"
            onClick={() => setShareOpen(true)}
            className="gap-1.5 h-10 px-3 shrink-0"
            aria-label="Share with your members"
          >
            <Share2 className="h-3.5 w-3.5" />
          </Button>
          <Button
            variant={liveMode ? "default" : "outline"}
            size="sm"
            onClick={() => setLiveMode((v) => !v)}
            className={
              liveMode
                ? "bg-green-600 hover:bg-green-700 text-white gap-1.5 h-10 px-3 shrink-0"
                : "gap-1.5 h-10 px-3 shrink-0"
            }
            aria-label={liveMode ? `Live mode on, refreshes in ${countdown}s` : "Enable live mode"}
          >
            <Radio className={`h-3.5 w-3.5 ${liveMode ? "animate-pulse" : ""}`} />
            {liveMode ? countdown : "Live"}
          </Button>
        </div>
      </div>

      {/* Search + public share strip */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
        <div className="relative flex-1 min-w-0 max-w-full sm:max-w-sm">
          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground pointer-events-none" />
          <Input
            type="search"
            placeholder="Find a member..."
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            className="h-9 pl-8 pr-8 text-sm"
            aria-label="Search members"
          />
          {search && (
            <button
              type="button"
              onClick={() => setSearch("")}
              aria-label="Clear search"
              className="absolute right-2 top-1/2 -translate-y-1/2 p-0.5 rounded text-muted-foreground hover:text-foreground"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
        {search.trim() && (
          <p className="text-xs text-muted-foreground self-center">
            {filteredMembers.length} match{filteredMembers.length === 1 ? "" : "es"}
          </p>
        )}
      </div>

      {/* R15 MR-D — Period transition banner (rollover notice) */}
      {showBanner && previousPeriod && (
        <PeriodTransitionBanner
          previousPeriod={previousPeriod}
          currentPeriod={currentPeriodMonth}
          onViewPast={() => {
            dismissBanner();
            setSelectedEndMonth(previousPeriod);
          }}
          onDismiss={dismissBanner}
        />
      )}

      {/* Error State */}
      {error && (
        <div className="bg-status-error border border-status-error-border rounded-lg p-4 flex items-center gap-3">
          <AlertCircle className="h-5 w-5 text-destructive flex-shrink-0" />
          <div className="flex-1">
            <p className="text-status-error-text font-medium">Error loading data</p>
            <p className="text-status-error-text text-sm">{error.message}</p>
          </div>
          <Button variant="outline" size="sm" onClick={() => refetch()}>
            Retry
          </Button>
        </div>
      )}

      {/* Summary Cards */}
      <SummaryCards
        greenCount={data?.data.summary.greenCount || 0}
        amberCount={data?.data.summary.amberCount || 0}
        redCount={data?.data.summary.redCount || 0}
        greyCount={data?.data.summary.greyCount || 0}
        isLoading={isLoading}
      />

      {/* Table */}
      <TrafficLightsTable
        members={filteredMembers}
        sortBy={sortBy}
        sortOrder={sortOrder}
        onSort={handleSort}
        onRowClick={handleRowClick}
        isLoading={isLoading}
      />

      {/* Pagination */}
      {data && data.data.pagination.total > 0 && !search.trim() && (
        <div className="flex flex-col sm:flex-row items-center justify-between gap-3">
          <p className="text-sm text-muted-foreground text-center sm:text-left">
            Showing {(page - 1) * limit + 1} to{" "}
            {Math.min(page * limit, data.data.pagination.total)} of{" "}
            {data.data.pagination.total} members
          </p>
          <div className="flex flex-col sm:flex-row items-center gap-3">
            <div className="flex items-center gap-2">
              <span className="text-sm text-muted-foreground">Show:</span>
              <Select
                value={limit >= data.data.pagination.total ? "all" : limit.toString()}
                onValueChange={(value) => {
                  const newLimit = value === "all" ? data.data.pagination.total : parseInt(value);
                  setLimit(newLimit);
                  setPage(1);
                }}
              >
                <SelectTrigger className="w-20 h-8">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="10">10</SelectItem>
                  <SelectItem value="20">20</SelectItem>
                  <SelectItem value="25">25</SelectItem>
                  <SelectItem value="50">50</SelectItem>
                  <SelectItem value="100">100</SelectItem>
                  <SelectItem value="all">All</SelectItem>
                </SelectContent>
              </Select>
            </div>
            {data.data.pagination.totalPages > 1 && (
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
                <span className="text-sm px-2 text-muted-foreground">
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
            )}
          </div>
        </div>
      )}

      {/* Member Improvement Modal */}
      <MemberImprovementModal
        memberId={selectedMemberId}
        memberName={selectedMember?.memberName || ""}
        company={selectedMember?.company || ""}
        rank={selectedMember?.rank || 0}
        open={!!selectedMemberId}
        onClose={handleCloseModal}
      />

      {/* Share public scoreboard */}
      <Dialog open={shareOpen} onOpenChange={setShareOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Share2 className="h-5 w-5 text-primary" />
              Share with your members
            </DialogTitle>
            <DialogDescription>
              Send this public Traffic Lights scoreboard link to your chapter members.
              {publicPin
                ? " They will need the chapter PIN to view it."
                : " No PIN is set — anyone with the link can view scores."}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 py-1">
            <div className="flex items-center gap-2 rounded-lg border bg-muted/40 p-2.5">
              <Link2 className="h-4 w-4 text-muted-foreground shrink-0" />
              <code className="flex-1 text-xs break-all text-foreground">
                {publicScoreboardUrl || "Loading…"}
              </code>
            </div>
            {publicPin && (
              <p className="text-xs text-muted-foreground">
                Public page PIN is configured in Settings → Chapter Profile.
              </p>
            )}
          </div>

          <DialogFooter className="gap-2 sm:gap-0">
            <Button type="button" variant="ghost" onClick={() => setShareOpen(false)}>
              Close
            </Button>
            <Button
              type="button"
              onClick={handleCopyPublicLink}
              disabled={!publicScoreboardUrl}
              className="gap-2"
            >
              {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
              {copied ? "Copied" : "Copy public link"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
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
      <div className="h-10 w-64 bg-muted rounded animate-pulse" />
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="h-24 bg-muted rounded-lg animate-pulse" />
        ))}
      </div>
      <div className="h-96 bg-muted rounded-lg animate-pulse" />
    </div>
  );
}
