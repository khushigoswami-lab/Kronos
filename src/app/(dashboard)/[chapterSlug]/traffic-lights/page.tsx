"use client";

import { useState, useEffect, useMemo, Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import dynamic from "next/dynamic";
import { useChapterContext } from "@/contexts/ChapterContext";
import { useDataRange } from "@/hooks/useDataRange";
import { useTrafficLights } from "@/hooks/useTrafficLights";
import { TrafficLightsTable } from "@/components/dashboard/TrafficLightsTable";
import { SummaryCards } from "@/components/dashboard/SummaryCards";
import { TrafficLightsHeaderStats } from "@/components/dashboard/TrafficLightsHeaderStats";
import { AutofetchBadge } from "@/components/bni-automation";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  AlertCircle,
  ChevronLeft,
  ChevronRight,
  Search,
  Share2,
  X,
} from "lucide-react";
import { PeriodSelector } from "@/components/scorecard/PeriodSelector";
import {
  buildRollingTrafficPeriodEntries,
  resolveRollingTrafficPeriod,
} from "@/lib/utils/period-utils";
import { PeriodTransitionBanner } from "@/components/scorecard/PeriodTransitionBanner";
import { InProgressBadge } from "@/components/scorecard/InProgressBadge";
import { usePeriodTransition } from "@/hooks/usePeriodTransition";
import { getCurrentPeriodMonth } from "@/lib/utils/current-period";
import { HeaderToolbar } from "@/contexts/HeaderToolbarContext";
import { toast } from "sonner";
import {
  buildPublicScoreboardShareMessage,
  fetchPublicScoreboardShare,
  type PublicScoreboardShare,
  whatsAppShareUrl,
} from "@/lib/public-scoreboard-share";

function formatMonth(yyyyMm: string): string {
  const [y, m] = yyyyMm.split("-").map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString("en-US", { month: "short", year: "numeric" });
}

// Lazy load the modal - it's not needed on initial render
const MemberImprovementModal = dynamic(
  () => import("@/components/dashboard/MemberImprovementModal").then(mod => ({ default: mod.MemberImprovementModal })),
  { ssr: false }
);

function TrafficLightsContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { selectedChapterId, selectedChapter } = useChapterContext();
  const [sortBy, setSortBy] = useState("totalScore");
  const [sortOrder, setSortOrder] = useState<"asc" | "desc">("desc");
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(25);
  const [selectedMemberId, setSelectedMemberId] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [shareDialogOpen, setShareDialogOpen] = useState(false);
  const [shareDraftMessage, setShareDraftMessage] = useState("");
  const [shareDraftLoading, setShareDraftLoading] = useState(false);
  const [shareData, setShareData] = useState<{ chapterId: string; data: PublicScoreboardShare } | null>(null);
  const currentShare = shareData?.chapterId === selectedChapterId ? shareData.data : null;

  const publicScoreboardUrl = useMemo(() => {
    if (typeof window === "undefined") return "";
    if (!currentShare) return "";
    return `${window.location.origin}${currentShare.publicPath}`;
  }, [currentShare]);

  const publicPin = currentShare?.publicPin ?? null;

  // Share fields have their own Traffic Lights permission; never read raw settings.
  useEffect(() => {
    setShareData(null);
    setShareDraftMessage("");
    setShareDialogOpen(false);
    if (!selectedChapterId) return;
    let cancelled = false;
    fetchPublicScoreboardShare(selectedChapterId)
      .then((data) => {
        if (!cancelled) setShareData(data ? { chapterId: selectedChapterId, data } : null);
      })
      .catch(() => {
        if (!cancelled) setShareData(null);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedChapterId]);

  const sharePreviewMessage = useMemo(() => {
    if (!publicScoreboardUrl) return "";
    return buildPublicScoreboardShareMessage({
      chapterName: currentShare?.chapterName,
      publicUrl: publicScoreboardUrl,
      publicPin,
    });
  }, [publicScoreboardUrl, currentShare?.chapterName, publicPin]);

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

  const resolvedPeriod = useMemo(
    () => resolveRollingTrafficPeriod(searchParams.get("period"), currentPeriodMonth),
    [currentPeriodMonth, searchParams],
  );
  const effectiveEndMonth = resolvedPeriod.endMonth;
  const dateRange = {
    startMonth: resolvedPeriod.startMonth,
    endMonth: resolvedPeriod.endMonth,
  };

  function selectPeriod(endMonth: string) {
    const next = new URLSearchParams(searchParams);
    next.set("period", endMonth);
    router.push(`?${next.toString()}`, { scroll: false });
    setPage(1);
  }

  // Detect period rollover for the transition banner.
  const { previousPeriod, shouldShow: showBanner, dismiss: dismissBanner } =
    usePeriodTransition(currentPeriodMonth);

  // Build the 3-entry dropdown; flag past as disabled if no data exists for it.
  const periodEntries = useMemo(() => {
    return buildRollingTrafficPeriodEntries(currentPeriodMonth).map((entry) => (
      entry.kind === "past" && dataRangeInfo?.earliestMonth && entry.endMonth < dataRangeInfo.earliestMonth
        ? { ...entry, disabled: true }
        : entry
    ));
  }, [currentPeriodMonth, dataRangeInfo?.earliestMonth]);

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
    refetchInterval: false,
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

  async function openShareDialog() {
    if (!selectedChapterId) {
      toast.error("Public scoreboard link is not available yet.");
      return;
    }
    setShareDialogOpen(true);
    setShareDraftLoading(true);
    setShareDraftMessage("");
    try {
      const data = await fetchPublicScoreboardShare(selectedChapterId);
      if (!data) throw new Error("Share unavailable");
      setShareData({ chapterId: selectedChapterId, data });
      const message = buildPublicScoreboardShareMessage({
        chapterName: data.chapterName,
        publicUrl: `${window.location.origin}${data.publicPath}`,
        publicPin: data.publicPin,
      });
      setShareDraftMessage(message);
    } catch {
      setShareData(null);
      setShareDraftMessage("");
      setShareDialogOpen(false);
      toast.error("Public scoreboard link is not available yet.");
    } finally {
      setShareDraftLoading(false);
    }
  }

  function handleShareViaWhatsApp() {
    const message = shareDraftMessage || sharePreviewMessage;
    if (!message.trim()) {
      toast.error("Nothing to share yet.");
      return;
    }
    window.open(whatsAppShareUrl(message), "_blank", "noopener,noreferrer");
  }

  async function handleCopyShareDraft() {
    const message = shareDraftMessage || sharePreviewMessage;
    if (!message.trim()) return;
    try {
      await navigator.clipboard.writeText(message);
      toast.success("Message copied");
    } catch {
      toast.error("Could not copy message");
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
              onChange={(endMonth) => selectPeriod(endMonth)}
              className="w-auto flex-1 min-w-0 sm:flex-none sm:w-[280px]"
            />
            {effectiveEndMonth === currentPeriodMonth && (
              <InProgressBadge className="hidden md:inline-flex shrink-0" />
            )}
            <span className="text-xs text-muted-foreground whitespace-nowrap hidden xl:inline shrink-0">
              Score as of {formatMonth(effectiveEndMonth)}
            </span>
            <div className="flex items-center gap-2 ml-auto shrink-0">
              <AutofetchBadge chapterId={selectedChapterId} />
              <Button
                variant="outline"
                size="sm"
                onClick={openShareDialog}
                className="gap-1.5 h-8 px-2.5"
              >
                <Share2 className="h-3.5 w-3.5" />
                <span className="hidden lg:inline">Share with your members</span>
                <span className="lg:hidden">Share</span>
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
            onChange={(endMonth) => selectPeriod(endMonth)}
            className="w-auto flex-1 min-w-0 h-10"
          />
          <Button
            variant="outline"
            size="sm"
            onClick={openShareDialog}
            className="gap-1.5 h-10 px-3 shrink-0"
            aria-label="Share with your members"
          >
            <Share2 className="h-3.5 w-3.5" />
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
            selectPeriod(previousPeriod);
          }}
          onDismiss={dismissBanner}
        />
      )}

      {resolvedPeriod.wasReset && (
        <p role="status" className="text-xs text-status-info-text">
          The requested period is no longer available. Showing the current In progress period.
        </p>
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

      <Dialog open={shareDialogOpen} onOpenChange={setShareDialogOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Share with your members</DialogTitle>
            <DialogDescription>
              WhatsApp will open with this message. The public link and PIN (if set in Settings)
              are filled in automatically.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label htmlFor="share-draft" className="text-sm font-medium">
              Message preview
            </Label>
            <textarea
              id="share-draft"
              readOnly
              value={shareDraftLoading ? "Loading your PIN and link…" : shareDraftMessage || sharePreviewMessage}
              rows={7}
              className="w-full rounded-md border border-input bg-muted/40 px-3 py-2 text-sm font-mono leading-relaxed resize-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              aria-busy={shareDraftLoading}
            />
            {publicPin && !shareDraftLoading && (
              <p className="text-xs text-muted-foreground">
                PIN <span className="font-semibold text-foreground">{publicPin}</span> is included in
                the message above.
              </p>
            )}
          </div>
          <DialogFooter className="flex-col-reverse sm:flex-row gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={handleCopyShareDraft}
              disabled={shareDraftLoading}
            >
              Copy message
            </Button>
            <Button
              type="button"
              className="bg-[#25D366] hover:bg-[#1da851] text-white gap-1.5"
              onClick={handleShareViaWhatsApp}
              disabled={shareDraftLoading}
            >
              <Share2 className="h-4 w-4" />
              Open in WhatsApp
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Member Improvement Modal */}
      <MemberImprovementModal
        memberId={selectedMemberId}
        memberName={selectedMember?.memberName || ""}
        company={selectedMember?.company || ""}
        rank={selectedMember?.rank || 0}
        score={selectedMember ?? null}
        periodMonth={effectiveEndMonth}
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
