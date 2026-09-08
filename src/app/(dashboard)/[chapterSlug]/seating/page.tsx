"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useSession } from "next-auth/react";
import {
  Loader2,
  Smartphone,
  Shuffle,
  FileUp,
  RotateCcw,
  Trash2,
  History,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";

import { useChapterContext } from "@/contexts/ChapterContext";
import { SeatingChart } from "@/components/seating/SeatingChart";
import { SeatEditor } from "@/components/seating/SeatEditor";
import { SidePanel } from "@/components/seating/SidePanel";
import { ImportCsvDialog } from "@/components/seating/ImportCsvDialog";
import { HistoryPanel } from "@/components/seating/HistoryPanel";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogDescription,
} from "@/components/ui/dialog";
import {
  useCurrentDraft,
  useCurrentPublished,
  useLayoutDefaults,
  usePublishDraft,
  useApplyPrevious,
  useRandomize,
  useDeleteDraft,
  useSaveDraft,
  useUpdateLayoutDefaults,
  usePowerTeam,
  useAddPowerTeamMember,
  useRemovePowerTeamMember,
  seatingKeys,
} from "@/hooks/useSeating";
import type { ResolvedAssignment, SeatingLayout, SeatingOrder } from "@/types/seating";
import { computeEffectiveLayout } from "@/lib/seating/seat-layout";
import { applyAssign, applyClear, applyRoleLock, getSeatedMemberIds } from "@/lib/seating/seat-editor-logic";
import { useMembers } from "@/hooks/useMembers";
import { useRoleDefinitions } from "@/hooks/useRoleDefinitions";
import { getDisplayAssignments, isChartEditable } from "./seating-config-logic";

/** Tailwind sm breakpoint -- drag/edit disabled below this. */
const DESKTOP_MIN_PX = 768;

// --- Create-draft helper (POST /api/chapters/:id/seating) -------------------

async function createDraft(chapterId: string): Promise<SeatingOrder> {
  const res = await fetch(`/api/chapters/${chapterId}/seating`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({}),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error((err as { error?: string }).error || "Failed to create draft");
  }
  return res.json();
}

function useCreateDraft(chapterId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => createDraft(chapterId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: seatingKeys.all(chapterId) });
    },
  });
}

// --- Confirm dialog ----------------------------------------------------------

type ConfirmDialogProps = {
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  destructive?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
};

function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel = "Confirm",
  destructive = false,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  return (
    <Dialog open={open} onOpenChange={(v) => !v && onCancel()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" onClick={onCancel}>
            Cancel
          </Button>
          <Button
            variant={destructive ? "destructive" : "default"}
            onClick={onConfirm}
          >
            {confirmLabel}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// --- Main page ---------------------------------------------------------------

export default function SeatingPage() {
  const { data: session } = useSession();
  const isSuperAdmin = session?.user?.role === "SUPER_ADMIN";
  const isChapterAdmin = session?.user?.role === "CHAPTER_ADMIN";
  const designations = session?.user?.designations ?? [];
  const isShowrunner = designations.includes("showrunner");
  // Seating editing restricted strictly to Showrunner & Chapter Admin / Superadmin
  // President, VP, and ST have view-only access
  const canEditSeating = isSuperAdmin || isChapterAdmin || isShowrunner;

  const { selectedChapterId: chapterId, isLoading: chapterLoading } =
    useChapterContext();

  // -- Data queries --
  const {
    data: draft,
    isLoading: draftLoading,
    error: draftError,
  } = useCurrentDraft(chapterId ?? "");
  const { data: published } = useCurrentPublished(chapterId ?? "");
  const { data: layoutDefaults, isLoading: layoutLoading } = useLayoutDefaults(
    chapterId ?? ""
  );
  const { data: activeMembersData } = useMembers(chapterId, { status: "ACTIVE", limit: 200 });
  const activeMemberCount = activeMembersData?.pagination.total ?? 0;
  const activeMembers = activeMembersData?.data ?? [];

  const { data: roleDefsData } = useRoleDefinitions(chapterId ?? null);
  const activeRoles = (roleDefsData?.data ?? []).filter((r) => r.isActive);

  // -- Local state --
  const [selectedSeat, setSelectedSeat] = useState<number | null>(null);
  const [selectedAssignment, setSelectedAssignment] =
    useState<ResolvedAssignment | null>(null);
  const [popoverOpen, setPopoverOpen] = useState(false);
  const [confirmPublish, setConfirmPublish] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [importCsvOpen, setImportCsvOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [visitorCount, setVisitorCount] = useState(0);
  // MR-4: draft vs published view toggle
  const [viewingPublished, setViewingPublished] = useState(false);
  // MR-4: shuffle ignore-locks toggle
  const [ignoreLocks, setIgnoreLocks] = useState(false);
  // -- Mobile detection (read-only below 768px) --
  const [isDesktop, setIsDesktop] = useState(true);
  useEffect(() => {
    if (typeof window === "undefined") return;
    const mq = window.matchMedia(`(min-width: ${DESKTOP_MIN_PX}px)`);
    const update = () => setIsDesktop(mq.matches);
    update();
    if (mq.addEventListener) {
      mq.addEventListener("change", update);
      return () => mq.removeEventListener("change", update);
    }
    // Older Safari
    mq.addListener(update);
    return () => mq.removeListener(update);
  }, []);

  // Responsive breakpoints
  const [showLeftRail, setShowLeftRail] = useState(false);
  const [showRightRail, setShowRightRail] = useState(true);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const leftMq = window.matchMedia("(min-width: 1440px)");
    const rightMq = window.matchMedia("(min-width: 1024px)");
    const updateLeft = () => setShowLeftRail(leftMq.matches);
    const updateRight = () => setShowRightRail(rightMq.matches);
    updateLeft(); updateRight();
    leftMq.addEventListener("change", updateLeft);
    rightMq.addEventListener("change", updateRight);
    return () => {
      leftMq.removeEventListener("change", updateLeft);
      rightMq.removeEventListener("change", updateRight);
    };
  }, []);

  // Collapse state (persisted)
  const [leftCollapsed, setLeftCollapsed] = useState(() => {
    try { return typeof window !== "undefined" && localStorage.getItem("seating:rail:left:collapsed") === "true"; }
    catch { return false; }
  });
  const [rightCollapsed, setRightCollapsed] = useState(() => {
    try { return typeof window !== "undefined" && localStorage.getItem("seating:rail:right:collapsed") === "true"; }
    catch { return false; }
  });

  const toggleLeft = useCallback(() => setLeftCollapsed(v => {
    const next = !v;
    try { localStorage.setItem("seating:rail:left:collapsed", String(next)); } catch {}
    return next;
  }), []);
  const toggleRight = useCallback(() => setRightCollapsed(v => {
    const next = !v;
    try { localStorage.setItem("seating:rail:right:collapsed", String(next)); } catch {}
    return next;
  }), []);

  // -- Stored layout (user-configured max capacity per ring) --
  const storedLayout: SeatingLayout = layoutDefaults
    ? {
        ltSeats: layoutDefaults.ltSeats,
        innerPerSide: layoutDefaults.innerPerSide,
        middlePerSide: layoutDefaults.middlePerSide,
        outerPerSide: layoutDefaults.outerPerSide,
      }
    : { ltSeats: 3, innerPerSide: 26, middlePerSide: 0, outerPerSide: 27 };

  // -- Effective layout for SeatingChart: trimmed to active members + buffer + visitors --
  // Falls back to storedLayout when member count is not loaded yet.
  const currentLayout: SeatingLayout = activeMemberCount > 0
    ? computeEffectiveLayout(storedLayout, activeMemberCount, visitorCount)
    : storedLayout;

  // -- Showrunners (up to 3 slots) --
  const showrunnerMemberIds: (string | null)[] = [
    layoutDefaults?.showrunnerMemberId ?? null,
    layoutDefaults?.showrunner2MemberId ?? null,
    layoutDefaults?.showrunner3MemberId ?? null,
  ];

  // -- The active seating data: prefer draft, fall back to published --
  const activeOrder = draft ?? published ?? null;
  const assignments: ResolvedAssignment[] = activeOrder?.assignments ?? [];
  const isDraft = !!draft;

  // MR-4: reset published-view toggle whenever the draft is deleted
  useEffect(() => {
    if (!isDraft) setViewingPublished(false);
  }, [isDraft]);

  // MR-4: display assignments respect draft/published view toggle
  const displayAssignments = useMemo(
    () => getDisplayAssignments(draft ?? null, published ?? null, viewingPublished),
    [draft, published, viewingPublished],
  );

  const seatedMemberIds = useMemo(
    () => getSeatedMemberIds(assignments),
    [assignments],
  );

  const lockedRoleIds = useMemo(
    () =>
      assignments
        .filter((a) => a.assignmentType === "ROLE_LOCKED" && a.role != null)
        .map((a) => a.role!.id),
    [assignments],
  );

  // Month label for the header
  const monthLabel =
    activeOrder?.monthLabel ??
    new Date().toLocaleString("en-US", { month: "long", year: "numeric" });

  // Showrunner display name (slot 1 for header/chart, back-compat)
  const showrunner = layoutDefaults?.showrunnerMember
    ? `${layoutDefaults.showrunnerMember.firstName} ${layoutDefaults.showrunnerMember.lastName}`
    : null;

  // -- Power Team data --
  const { data: powerTeamData } = usePowerTeam(chapterId ?? "");
  const powerTeamMembers = powerTeamData ?? [];
  const powerTeamMemberIds = useMemo(
    () => powerTeamMembers.map((pt) => pt.memberId),
    [powerTeamMembers],
  );

  // -- Mutations --
  const createDraftMut = useCreateDraft(chapterId ?? "");
  const publishMut = usePublishDraft(chapterId ?? "");
  const applyPreviousMut = useApplyPrevious(chapterId ?? "");
  const randomizeMut = useRandomize(chapterId ?? "");
  const deleteDraftMut = useDeleteDraft(chapterId ?? "");
  const saveDraftMut = useSaveDraft(chapterId ?? "");
  const updateLayoutMut = useUpdateLayoutDefaults(chapterId ?? "");
  const addPowerTeamMut = useAddPowerTeamMember(chapterId ?? "");
  const removePowerTeamMut = useRemovePowerTeamMember(chapterId ?? "");

  // -- Handlers --
  const handleSeatClick = useCallback(
    (seatNumber: number) => {
      const a = displayAssignments.find((x) => x.seatNumber === seatNumber) ?? null;
      setSelectedSeat(seatNumber);
      setSelectedAssignment(a);
      setPopoverOpen(true);
    },
    [displayAssignments]
  );

  const handleSeatAssign = useCallback(
    (seatNumber: number, memberId: string) => {
      if (!draft?.id || !chapterId) return;
      const next = applyAssign(assignments, seatNumber, memberId, activeMembers);
      saveDraftMut.mutate({ orderId: draft.id, assignments: next });
    },
    [draft, chapterId, assignments, activeMembers, saveDraftMut],
  );

  const handleSeatClear = useCallback(
    (seatNumber: number) => {
      if (!draft?.id || !chapterId) return;
      const next = applyClear(assignments, seatNumber);
      saveDraftMut.mutate({ orderId: draft.id, assignments: next });
    },
    [draft, chapterId, assignments, saveDraftMut],
  );

  const handleRoleLock = useCallback(
    (seatNumber: number, roleId: string, roleName: string, roleSlug: string) => {
      if (!draft?.id || !chapterId) return;
      const next = applyRoleLock(assignments, seatNumber, roleId, roleName, roleSlug);
      saveDraftMut.mutate({ orderId: draft.id, assignments: next });
    },
    [draft, chapterId, assignments, saveDraftMut],
  );

  const handleLayoutChange = useCallback(
    (layout: SeatingLayout) => {
      if (!chapterId) return;
      updateLayoutMut.mutate({
        ltSeats: layout.ltSeats,
        innerPerSide: layout.innerPerSide,
        middlePerSide: layout.middlePerSide,
        outerPerSide: layout.outerPerSide,
      });
    },
    [chapterId, updateLayoutMut],
  );

  const handleRandomize = useCallback(() => {
    if (!draft?.id || !chapterId) return;
    randomizeMut.mutate({ orderId: draft.id, preserveLocked: !ignoreLocks });
  }, [draft, chapterId, randomizeMut, ignoreLocks]);

  const handleApplyPrevious = useCallback(() => {
    if (!chapterId) return;
    applyPreviousMut.mutate();
  }, [chapterId, applyPreviousMut]);

  const handleResetDraft = useCallback(() => {
    setConfirmReset(true);
  }, []);

  const handleResetConfirmed = useCallback(() => {
    if (!draft?.id || !chapterId) return;
    setConfirmReset(false);
    deleteDraftMut.mutate({ orderId: draft.id });
  }, [draft, chapterId, deleteDraftMut]);

  const handlePublish = useCallback(() => {
    setConfirmPublish(true);
  }, []);

  const handlePublishConfirmed = useCallback(() => {
    if (!draft?.id || !chapterId) return;
    setConfirmPublish(false);
    publishMut.mutate({ orderId: draft.id });
  }, [draft, chapterId, publishMut]);

  const handleStartNew = useCallback(() => {
    if (!chapterId) return;
    createDraftMut.mutate();
  }, [chapterId, createDraftMut]);

  const handleImportCsv = useCallback(() => {
    setImportCsvOpen(true);
  }, []);

  const handleShowrunnerChange = useCallback(
    (idx: number, memberId: string | null) => {
      if (!chapterId) return;
      const keys = ["showrunnerMemberId", "showrunner2MemberId", "showrunner3MemberId"] as const;
      updateLayoutMut.mutate({ [keys[idx]]: memberId });
    },
    [chapterId, updateLayoutMut],
  );

  /**
   * Swap two seats in the current draft. Optimistic -- call the saveDraft
   * mutation with the swapped assignments. On error react-query invalidation
   * will rehydrate the original.
   */
  const handleSeatSwap = useCallback(
    (sourceSeat: number, targetSeat: number) => {
      if (!draft?.id || !chapterId) return;
      // Build a fresh assignments map with the two seats swapped.
      const next: ResolvedAssignment[] = assignments.map((a) => {
        if (a.seatNumber === sourceSeat) {
          const target = assignments.find((x) => x.seatNumber === targetSeat);
          return {
            ...a,
            assignmentType: target?.assignmentType ?? "EMPTY",
            member: target?.member ?? null,
            role: target?.role ?? null,
            isVisitorAnchor: target?.isVisitorAnchor ?? false,
          };
        }
        if (a.seatNumber === targetSeat) {
          const source = assignments.find((x) => x.seatNumber === sourceSeat);
          return {
            ...a,
            assignmentType: source?.assignmentType ?? "EMPTY",
            member: source?.member ?? null,
            role: source?.role ?? null,
            isVisitorAnchor: source?.isVisitorAnchor ?? false,
          };
        }
        return a;
      });

      saveDraftMut.mutate({
        orderId: draft.id,
        assignments: next,
      });
    },
    [draft, chapterId, assignments, saveDraftMut],
  );

  const handleAddPowerTeamMember = useCallback(
    (memberId: string) => {
      if (!chapterId) return;
      addPowerTeamMut.mutate({ memberId });
    },
    [chapterId, addPowerTeamMut],
  );

  const handleRemovePowerTeamMember = useCallback(
    (memberId: string) => {
      if (!chapterId) return;
      removePowerTeamMut.mutate({ memberId });
    },
    [chapterId, removePowerTeamMut],
  );

  /**
   * Toggle PERSON_LOCKED vs FREE for a seat. Lock requires a member; toggling
   * on an empty seat is a no-op.
   */
  const handleLockToggle = useCallback(
    (seatNumber: number) => {
      if (!draft?.id || !chapterId) return;
      const current = assignments.find((a) => a.seatNumber === seatNumber);
      if (!current || current.assignmentType === "EMPTY") return;
      const isLocked =
        current.assignmentType === "PERSON_LOCKED" ||
        current.assignmentType === "ROLE_LOCKED";
      const next: ResolvedAssignment[] = assignments.map((a) => {
        if (a.seatNumber !== seatNumber) return a;
        return {
          ...a,
          assignmentType: isLocked ? "FREE" : "PERSON_LOCKED",
        };
      });
      saveDraftMut.mutate({ orderId: draft.id, assignments: next });
    },
    [draft, chapterId, assignments, saveDraftMut],
  );

  // -- Loading state --
  const isLoading = chapterLoading || draftLoading || layoutLoading;

  if (isLoading) {
    return (
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          height: "100%",
          minHeight: "300px",
          color: "var(--muted-foreground)",
          gap: "10px",
        }}
      >
        <Loader2 className="animate-spin" style={{ width: 20, height: 20 }} />
        <span
          style={{
            fontFamily: "var(--font-mono, 'Geist Mono', monospace)",
            fontSize: "12px",
            letterSpacing: "0.06em",
          }}
        >
          Loading seating...
        </span>
      </div>
    );
  }

  if (!chapterId) {
    return (
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          height: "100%",
          minHeight: "300px",
          color: "var(--muted-foreground)",
          fontSize: "13px",
        }}
      >
        No chapter selected.
      </div>
    );
  }

  if (draftError) {
    return (
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          height: "100%",
          minHeight: "300px",
          color: "var(--destructive)",
          fontSize: "13px",
        }}
      >
        {String(draftError)}
      </div>
    );
  }

  // -- No data at all -- show "Start new seating" CTA --
  if (!draft && !published) {
    return (
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          height: "100%",
          minHeight: "300px",
          gap: "16px",
        }}
      >
        <p
          style={{
            fontFamily: "var(--font-display, 'Fraunces', serif)",
            fontSize: "20px",
            fontWeight: 500,
            color: "var(--foreground)",
            margin: 0,
          }}
        >
          No seating arrangement yet
        </p>
        <p
          style={{
            fontSize: "13px",
            color: "var(--muted-foreground)",
            margin: 0,
          }}
        >
          Create a draft to start placing members for this meeting.
        </p>
        <Button
          onClick={handleStartNew}
          disabled={createDraftMut.isPending}
          style={{
            background: "var(--bni-red, #CF202E)",
            color: "white",
            border: "none",
            fontWeight: 600,
          }}
        >
          {createDraftMut.isPending ? (
            <>
              <Loader2 className="animate-spin mr-2" style={{ width: 14, height: 14 }} />
              Creating...
            </>
          ) : (
            "Start new seating"
          )}
        </Button>
      </div>
    );
  }

  // ---------------------------------------------------------------------------
  // Full page layout
  // ---------------------------------------------------------------------------
  const venueChipStyle: React.CSSProperties = {
    fontFamily: "var(--font-mono, 'Geist Mono', monospace)",
    fontSize: "10px",
    padding: "1px 6px",
    border: "1px solid var(--border)",
    borderRadius: "3px",
    color: "var(--muted-foreground)",
    whiteSpace: "nowrap",
  };

  return (
    <>
      {/* -- Page wrapper -- full viewport height minus sidebar -- */}
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          height: "100%",
          minHeight: 0,
          overflow: "hidden",
        }}
      >
        {/* -- Toolbar -- */}
        <header
          style={{
            position: "sticky",
            top: 0,
            zIndex: 10,
            background: "var(--background)",
            borderBottom: "1px solid var(--border)",
            height: "var(--seating-toolbar-h)",
            display: "flex",
            alignItems: "center",
            padding: "0 20px",
            gap: "12px",
            flexShrink: 0,
          }}
        >
          {/* LEFT: title + draft badge + venue chips */}
          <div
            style={{
              flexShrink: 0,
              display: "flex",
              alignItems: "center",
              gap: "12px",
            }}
          >
            {/* Title + month */}
            <h1
              style={{
                display: "flex",
                alignItems: "center",
                gap: 0,
                whiteSpace: "nowrap",
                margin: 0,
                padding: 0,
                fontWeight: "inherit",
              }}
            >
              <span
                style={{
                  fontFamily: "var(--font-display, 'Fraunces', serif)",
                  fontWeight: 500,
                  fontSize: "18px",
                  letterSpacing: "-0.01em",
                  lineHeight: 1,
                }}
              >
                Seating
              </span>
              <span
                style={{
                  color: "var(--muted-foreground)",
                  margin: "0 6px",
                  fontFamily: "var(--font-display, 'Fraunces', serif)",
                  fontSize: "18px",
                  fontWeight: 300,
                }}
              >
                {"·"}
              </span>
              <span
                style={{
                  fontFamily: "var(--font-display, 'Fraunces', serif)",
                  fontSize: "16px",
                  fontStyle: "italic",
                  fontWeight: 400,
                  color: "var(--muted-foreground)",
                }}
              >
                {monthLabel}
              </span>
            </h1>

            {/* Draft badge */}
            {isDraft && (
              <span
                style={{
                  display: "inline-block",
                  padding: "2px 8px",
                  fontFamily: "var(--font-mono, 'Geist Mono', monospace)",
                  fontSize: "9px",
                  fontWeight: 600,
                  textTransform: "uppercase",
                  letterSpacing: "0.12em",
                  color: "var(--seating-lock, #D4A574)",
                  background: "var(--lock-soft, rgba(212,165,116,0.10))",
                  border: "1px solid var(--lock-strong, rgba(212,165,116,0.45))",
                  borderRadius: "3px",
                }}
              >
                Draft
              </span>
            )}

            {/* Venue chips */}
            <div style={{ display: "flex", alignItems: "center", gap: "4px" }}>
              <span style={venueChipStyle}>LT {currentLayout.ltSeats}</span>
              <span style={venueChipStyle}>Inner {currentLayout.innerPerSide}</span>
              <span style={venueChipStyle}>Outer {currentLayout.outerPerSide}</span>
              {showrunner && (
                <span
                  title={showrunner}
                  style={{ ...venueChipStyle, color: "var(--bni-red, #CF202E)", cursor: "default" }}
                >
                  {"★"} {showrunner}
                </span>
              )}
            </div>
          </div>

          {/* CENTER: action buttons */}
          {canEditSeating && (
            <div
              style={{
                flex: 1,
                display: "flex",
                alignItems: "center",
                gap: "8px",
                justifyContent: "center",
              }}
            >
              {/* Shuffle + ignore-locks toggle grouped */}
              <div style={{ display: "flex", alignItems: "center", gap: "4px" }}>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={handleRandomize}
                  disabled={!isDraft || randomizeMut.isPending}
                  aria-label="Shuffle seating"
                >
                  {randomizeMut.isPending ? (
                    <Loader2 className="animate-spin" style={{ width: 14, height: 14, marginRight: 4 }} />
                  ) : (
                    <Shuffle style={{ width: 14, height: 14, marginRight: 4 }} />
                  )}
                  Shuffle
                </Button>
                {/* Ignore locks toggle — only meaningful when a draft exists */}
                {isDraft && (
                  <button
                    type="button"
                    role="switch"
                    aria-checked={ignoreLocks}
                    aria-label="Ignore locked seats when shuffling"
                    title={ignoreLocks ? "Ignoring locked seats" : "Respecting locked seats"}
                    onClick={() => setIgnoreLocks((v) => !v)}
                    style={{
                      width: "28px",
                      height: "16px",
                      borderRadius: "8px",
                      border: "none",
                      cursor: "pointer",
                      background: ignoreLocks ? "var(--bni-red, #CF202E)" : "var(--border)",
                      position: "relative",
                      flexShrink: 0,
                      transition: "background 150ms ease",
                    }}
                  >
                    <span
                      style={{
                        position: "absolute",
                        top: "2px",
                        left: ignoreLocks ? "14px" : "2px",
                        width: "12px",
                        height: "12px",
                        borderRadius: "50%",
                        background: "white",
                        transition: "left 150ms ease",
                      }}
                    />
                  </button>
                )}
              </div>

              <Button
                variant="outline"
                size="sm"
                onClick={handleImportCsv}
                disabled={!isDraft}
                aria-label="Import CSV"
              >
                <FileUp style={{ width: 14, height: 14, marginRight: 4 }} />
                Import CSV
              </Button>

              <Button
                variant="outline"
                size="sm"
                onClick={handleApplyPrevious}
                disabled={!isDraft || applyPreviousMut.isPending}
                aria-label="Apply previous seating"
              >
                {applyPreviousMut.isPending ? (
                  <Loader2 className="animate-spin" style={{ width: 14, height: 14, marginRight: 4 }} />
                ) : (
                  <RotateCcw style={{ width: 14, height: 14, marginRight: 4 }} />
                )}
                Apply Previous
              </Button>

              <Button
                variant="outline"
                size="sm"
                onClick={handleResetDraft}
                disabled={!isDraft}
                aria-label="Reset draft"
              >
                <Trash2 style={{ width: 14, height: 14, marginRight: 4 }} />
                Reset
              </Button>
            </div>
          )}

          {/* RIGHT: history + toggle + publish/new-draft */}
          <div
            style={{
              flexShrink: 0,
              display: "flex",
              alignItems: "center",
              gap: "8px",
            }}
          >
            {!canEditSeating && (
              <span
                style={{
                  fontSize: "11px",
                  padding: "3px 8px",
                  borderRadius: "4px",
                  background: "var(--muted)",
                  color: "var(--muted-foreground)",
                  fontWeight: 600,
                  border: "1px solid var(--border)",
                }}
              >
                View Only
              </span>
            )}

            <Button
              variant="ghost"
              size="sm"
              onClick={() => setHistoryOpen(true)}
              aria-label="View history"
            >
              <History style={{ width: 14, height: 14, marginRight: 4 }} />
              History
            </Button>

            {/* MR-4: Draft vs Published view toggle -- only shown when both exist */}
            {isDraft && published && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => setViewingPublished((v) => !v)}
                style={
                  viewingPublished
                    ? {
                        borderColor: "var(--bni-red, #CF202E)",
                        background: "rgba(207,32,46,0.08)",
                        color: "var(--bni-red, #CF202E)",
                      }
                    : {}
                }
              >
                {viewingPublished ? "Draft" : "View published"}
              </Button>
            )}

            {/* Publish button (when draft exists and user can edit) */}
            {canEditSeating && isDraft && (
              <Button
                size="sm"
                onClick={handlePublish}
                disabled={publishMut.isPending}
                style={{
                  background: "var(--bni-red, #CF202E)",
                  color: "white",
                  border: "none",
                }}
              >
                {publishMut.isPending && (
                  <Loader2 className="animate-spin" style={{ width: 12, height: 12, marginRight: 4 }} />
                )}
                Publish
              </Button>
            )}

            {/* New draft button (when only published exists and user can edit) */}
            {canEditSeating && !isDraft && published && (
              <Button
                variant="outline"
                size="sm"
                onClick={handleStartNew}
                disabled={createDraftMut.isPending}
                style={{
                  borderColor: "var(--bni-red, #CF202E)",
                  color: "var(--bni-red, #CF202E)",
                }}
              >
                {createDraftMut.isPending && (
                  <Loader2 className="animate-spin" style={{ width: 12, height: 12, marginRight: 4 }} />
                )}
                New draft
              </Button>
            )}
          </div>
        </header>

        {/* -- Body: 3-zone flex layout -- */}
        <div
          style={{
            display: "flex",
            flexDirection: "row",
            flex: 1,
            minHeight: 0,
            overflow: "hidden",
          }}
        >
          {/* LEFT ASIDE: roster placeholder */}
          {showLeftRail && (
            <aside
              style={{
                width: leftCollapsed ? "36px" : "var(--seating-rail-w)",
                transition: "width var(--seating-rail-transition-duration, 240ms) cubic-bezier(0.4,0,0.2,1)",
                overflow: "hidden",
                flexShrink: 0,
                borderRight: "1px solid var(--border)",
                position: "relative",
              }}
            >
              {!leftCollapsed && (
                <>
                  {/* Placeholder content */}
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      height: "100%",
                      paddingRight: "20px",
                    }}
                  >
                    <span
                      style={{
                        fontFamily: "var(--font-mono, 'Geist Mono', monospace)",
                        fontSize: "9px",
                        textTransform: "uppercase",
                        letterSpacing: "0.16em",
                        color: "var(--muted-foreground)",
                      }}
                    >
                      ROSTER
                    </span>
                  </div>
                  {/* Collapse handle on right edge */}
                  <button
                    type="button"
                    onClick={toggleLeft}
                    aria-label="Collapse roster rail"
                    style={{
                      position: "absolute",
                      top: 0,
                      right: 0,
                      width: "20px",
                      height: "100%",
                      background: "transparent",
                      border: "none",
                      borderLeft: "1px solid var(--border)",
                      cursor: "pointer",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      padding: 0,
                    }}
                  >
                    <ChevronLeft style={{ width: 16, height: 16, color: "var(--muted-foreground)" }} />
                  </button>
                </>
              )}
              {leftCollapsed && (
                <button
                  type="button"
                  onClick={toggleLeft}
                  aria-label="Expand roster rail"
                  style={{
                    width: "100%",
                    height: "100%",
                    background: "transparent",
                    border: "none",
                    cursor: "pointer",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    padding: 0,
                  }}
                >
                  <ChevronRight style={{ width: 16, height: 16, color: "var(--muted-foreground)" }} />
                </button>
              )}
            </aside>
          )}

          {/* CENTER: chart canvas */}
          <section
            style={{
              flex: 1,
              minWidth: 0,
              padding: "12px 16px 12px",
              overflow: "hidden",
              display: "flex",
              flexDirection: "column",
              minHeight: 0,
            }}
          >
            {/* If only published exists, show "start draft" CTA above chart */}
            {!isDraft && published && (
              <div
                style={{
                  marginBottom: "16px",
                  padding: "10px 16px",
                  borderRadius: "6px",
                  background: "var(--card)",
                  border: "1px solid var(--border)",
                  display: "flex",
                  alignItems: "center",
                  gap: "12px",
                  alignSelf: "stretch",
                  justifyContent: "space-between",
                }}
              >
                <span
                  style={{ fontSize: "12px", color: "var(--muted-foreground)" }}
                >
                  Viewing published seating. Create a draft to make changes.
                </span>
                <button
                  type="button"
                  onClick={handleStartNew}
                  disabled={createDraftMut.isPending}
                  style={{
                    fontFamily: "inherit",
                    fontSize: "12px",
                    fontWeight: 600,
                    padding: "5px 12px",
                    borderRadius: "5px",
                    border: "1px solid var(--bni-red, #CF202E)",
                    background: "var(--bni-red, #CF202E)",
                    color: "white",
                    cursor: createDraftMut.isPending ? "not-allowed" : "pointer",
                    opacity: createDraftMut.isPending ? 0.7 : 1,
                    whiteSpace: "nowrap",
                  }}
                >
                  {createDraftMut.isPending ? "Creating..." : "New draft"}
                </button>
              </div>
            )}

            {/* Mobile banner -- read-only below the desktop breakpoint */}
            {!isDesktop && isDraft && (
              <div
                role="status"
                style={{
                  marginBottom: "12px",
                  padding: "10px 14px",
                  borderRadius: "6px",
                  background: "var(--card)",
                  border: "1px solid var(--lock-strong, var(--border))",
                  display: "flex",
                  alignItems: "center",
                  gap: "10px",
                  color: "var(--foreground)",
                }}
              >
                <Smartphone size={16} aria-hidden="true" />
                <span style={{ fontSize: "12px", lineHeight: 1.4 }}>
                  <strong>Edit on desktop.</strong> Drag, lock, and shuffle are
                  disabled on small screens -- viewing only.
                </span>
              </div>
            )}

            <SeatingChart
              layout={currentLayout}
              assignments={displayAssignments}
              selectedSeat={selectedSeat ?? undefined}
              onSeatClick={handleSeatClick}
              editable={canEditSeating && isChartEditable(isDraft, isDesktop, viewingPublished)}
              showrunnerMemberIds={showrunnerMemberIds}
              powerTeamMemberIds={powerTeamMemberIds}
              onSwap={canEditSeating ? handleSeatSwap : () => {}}
              onLockToggle={canEditSeating ? handleLockToggle : () => {}}
            />
          </section>

          {/* RIGHT ASIDE: config rail */}
          {showRightRail && (
            <aside
              style={{
                width: rightCollapsed ? "36px" : "var(--seating-rail-w)",
                transition: "width var(--seating-rail-transition-duration, 240ms) cubic-bezier(0.4,0,0.2,1)",
                overflow: "hidden",
                flexShrink: 0,
                borderLeft: "1px solid var(--border)",
                position: "relative",
                display: "flex",
                flexDirection: "row",
              }}
            >
              {!rightCollapsed && (
                <>
                  {/* SidePanel fills the rail */}
                  <div style={{ flex: 1, overflow: "auto", minWidth: 0 }}>
                    <SidePanel
                      layout={storedLayout}
                      assignments={displayAssignments}
                      isDraft={canEditSeating && isDraft}
                      onLayoutChange={canEditSeating ? handleLayoutChange : () => {}}
                      onVisitorCountChange={canEditSeating ? setVisitorCount : () => {}}
                      visitorCount={visitorCount}
                      activeMembers={activeMembers}
                      showrunnerMemberIds={showrunnerMemberIds}
                      onShowrunnerChange={canEditSeating ? handleShowrunnerChange : () => {}}
                      powerTeamMembers={powerTeamMembers}
                      onAddPowerTeamMember={canEditSeating ? handleAddPowerTeamMember : () => {}}
                      onRemovePowerTeamMember={canEditSeating ? handleRemovePowerTeamMember : () => {}}
                      isAddingPowerTeam={addPowerTeamMut.isPending}
                      chapterId={chapterId ?? ""}
                    />
                  </div>
                  {/* Collapse handle on right edge */}
                  <button
                    type="button"
                    onClick={toggleRight}
                    aria-label="Collapse config rail"
                    style={{
                      width: "20px",
                      flexShrink: 0,
                      background: "transparent",
                      border: "none",
                      borderLeft: "1px solid var(--border)",
                      cursor: "pointer",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      padding: 0,
                    }}
                  >
                    <ChevronRight style={{ width: 16, height: 16, color: "var(--muted-foreground)" }} />
                  </button>
                </>
              )}
              {rightCollapsed && (
                <button
                  type="button"
                  onClick={toggleRight}
                  aria-label="Expand config rail"
                  style={{
                    width: "100%",
                    height: "100%",
                    background: "transparent",
                    border: "none",
                    cursor: "pointer",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    padding: 0,
                  }}
                >
                  <ChevronLeft style={{ width: 16, height: 16, color: "var(--muted-foreground)" }} />
                </button>
              )}
            </aside>
          )}
        </div>
      </div>

      {/* -- Seat editor (Phase 4) -- */}
      <SeatEditor
        seatNumber={selectedSeat}
        assignment={selectedAssignment}
        open={popoverOpen}
        isDraft={canEditSeating && isDraft && !viewingPublished}
        activeMembers={activeMembers}
        seatedMemberIds={seatedMemberIds}
        roles={activeRoles}
        lockedRoleIds={lockedRoleIds}
        onAssign={handleSeatAssign}
        onClear={handleSeatClear}
        onRoleLock={handleRoleLock}
        onClose={() => {
          setPopoverOpen(false);
          setSelectedSeat(null);
          setSelectedAssignment(null);
        }}
      />

      {/* -- Publish confirm dialog -- */}
      <ConfirmDialog
        open={confirmPublish}
        title="Publish seating?"
        description="This will replace the currently published seating arrangement. Members will see the new layout immediately, and PPT auto-generate will use this seat order for weekly presenters."
        confirmLabel="Publish"
        onConfirm={handlePublishConfirmed}
        onCancel={() => setConfirmPublish(false)}
      />

      {/* -- Reset draft confirm dialog -- */}
      <ConfirmDialog
        open={confirmReset}
        title="Reset draft?"
        description="This will permanently delete the current draft. The published arrangement (if any) will be preserved."
        confirmLabel="Reset"
        destructive
        onConfirm={handleResetConfirmed}
        onCancel={() => setConfirmReset(false)}
      />

      {/* -- CSV import dialog -- */}
      {chapterId && (
        <ImportCsvDialog
          open={importCsvOpen}
          chapterId={chapterId}
          onOpenChange={setImportCsvOpen}
        />
      )}

      {/* -- History panel -- */}
      {chapterId && (
        <HistoryPanel
          chapterId={chapterId}
          open={historyOpen}
          onClose={() => setHistoryOpen(false)}
          hasDraft={isDraft}
        />
      )}
    </>
  );
}
