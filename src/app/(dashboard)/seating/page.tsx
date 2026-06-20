"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Loader2, Smartphone } from "lucide-react";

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

/** Tailwind sm breakpoint — drag/edit disabled below this. */
const DESKTOP_MIN_PX = 768;

// ─── Create-draft helper (POST /api/chapters/:id/seating) ───────────────────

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

// ─── Confirm dialog ───────────────────────────────────────────────────────────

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

// ─── Main page ────────────────────────────────────────────────────────────────

export default function SeatingPage() {
  const { selectedChapterId: chapterId, isLoading: chapterLoading } =
    useChapterContext();

  // ── Data queries ──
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

  // ── Local state ──
  const [selectedSeat, setSelectedSeat] = useState<number | null>(null);
  const [selectedAssignment, setSelectedAssignment] =
    useState<ResolvedAssignment | null>(null);
  const [popoverOpen, setPopoverOpen] = useState(false);
  const [confirmPublish, setConfirmPublish] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [importCsvOpen, setImportCsvOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [visitorCount, setVisitorCount] = useState(0);
  // MR-4: draft ↔ published view toggle
  const [viewingPublished, setViewingPublished] = useState(false);
  // MR-4: shuffle ignore-locks toggle
  const [ignoreLocks, setIgnoreLocks] = useState(false);
  // ── Mobile detection (read-only below 768px) ──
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

  // ── Stored layout (user-configured max capacity per ring) ──
  const storedLayout: SeatingLayout = layoutDefaults
    ? {
        ltSeats: layoutDefaults.ltSeats,
        innerPerSide: layoutDefaults.innerPerSide,
        middlePerSide: layoutDefaults.middlePerSide,
        outerPerSide: layoutDefaults.outerPerSide,
      }
    : { ltSeats: 3, innerPerSide: 26, middlePerSide: 0, outerPerSide: 27 };

  // ── Effective layout for SeatingChart: trimmed to active members + buffer + visitors ──
  // Falls back to storedLayout when member count isn't loaded yet.
  const currentLayout: SeatingLayout = activeMemberCount > 0
    ? computeEffectiveLayout(storedLayout, activeMemberCount, visitorCount)
    : storedLayout;

  // ── Showrunners (up to 3 slots) ──
  const showrunnerMemberIds: (string | null)[] = [
    layoutDefaults?.showrunnerMemberId ?? null,
    layoutDefaults?.showrunner2MemberId ?? null,
    layoutDefaults?.showrunner3MemberId ?? null,
  ];

  // ── The active seating data: prefer draft, fall back to published ──
  const activeOrder = draft ?? published ?? null;
  const assignments: ResolvedAssignment[] = activeOrder?.assignments ?? [];
  const isDraft = !!draft;

  // MR-4: reset published-view toggle whenever the draft is deleted
  useEffect(() => {
    if (!isDraft) setViewingPublished(false);
  }, [isDraft]);

  // MR-4: display assignments respect draft/published view toggle
  const displayAssignments: ResolvedAssignment[] = getDisplayAssignments(
    draft ?? null,
    published ?? null,
    viewingPublished,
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

  // ── Power Team data ──
  const { data: powerTeamData } = usePowerTeam(chapterId ?? "");
  const powerTeamMembers = powerTeamData ?? [];
  const powerTeamMemberIds = powerTeamMembers.map((pt) => pt.memberId);

  // ── Mutations ──
  const createDraftMut = useCreateDraft(chapterId ?? "");
  const publishMut = usePublishDraft(chapterId ?? "");
  const applyPreviousMut = useApplyPrevious(chapterId ?? "");
  const randomizeMut = useRandomize(chapterId ?? "");
  const deleteDraftMut = useDeleteDraft(chapterId ?? "");
  const saveDraftMut = useSaveDraft(chapterId ?? "");
  const updateLayoutMut = useUpdateLayoutDefaults(chapterId ?? "");
  const addPowerTeamMut = useAddPowerTeamMember(chapterId ?? "");
  const removePowerTeamMut = useRemovePowerTeamMember(chapterId ?? "");

  // ── Handlers ──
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
   * Swap two seats in the current draft. Optimistic — call the saveDraft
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
   * Toggle PERSON_LOCKED <-> FREE for a seat. Lock requires a member; toggling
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

  // ── Loading state ──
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
          Loading seating…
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

  // ── No data at all — show "Start new seating" CTA ──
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
              Creating…
            </>
          ) : (
            "Start new seating"
          )}
        </Button>
      </div>
    );
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // Full page layout
  // ─────────────────────────────────────────────────────────────────────────────
  return (
    <>
      {/* ── Page wrapper — full viewport height minus sidebar ── */}
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          height: "100%",
          minHeight: 0,
          overflow: "hidden",
        }}
      >
        {/* ── Header ── */}
        <header
          style={{
            borderBottom: "1px solid var(--border)",
            padding: "14px 24px",
            display: "grid",
            gridTemplateColumns: "auto 1fr auto",
            alignItems: "center",
            gap: "24px",
            flexShrink: 0,
          }}
        >
          {/* Left: page title + draft badge */}
          <h1
            style={{
              fontFamily: "var(--font-display, 'Fraunces', serif)",
              fontWeight: 500,
              fontSize: "22px",
              letterSpacing: "-0.02em",
              lineHeight: 1,
              margin: 0,
              fontVariationSettings: '"opsz" 144',
              display: "flex",
              alignItems: "center",
              gap: 0,
              whiteSpace: "nowrap",
            }}
          >
            <span>Seating</span>
            <span
              style={{
                color: "var(--text-subtle, var(--muted-foreground))",
                margin: "0 8px",
                fontWeight: 300,
              }}
            >
              ·
            </span>
            <span
              style={{
                color: "var(--muted-foreground)",
                fontStyle: "italic",
                fontWeight: 400,
                fontSize: "20px",
              }}
            >
              {monthLabel}
            </span>
            {isDraft && (
              <span
                style={{
                  display: "inline-block",
                  verticalAlign: "middle",
                  marginLeft: "10px",
                  padding: "2px 8px",
                  fontFamily: "var(--font-mono, 'Geist Mono', monospace)",
                  fontSize: "9px",
                  fontWeight: 600,
                  textTransform: "uppercase",
                  letterSpacing: "0.12em",
                  color: "var(--seating-lock, #D4A574)",
                  background: "var(--seating-lock-soft, rgba(212,165,116,0.10))",
                  border: "1px solid var(--seating-lock-strong, rgba(212,165,116,0.45))",
                  borderRadius: "3px",
                }}
              >
                Draft
              </span>
            )}
          </h1>

          {/* Center: venue/meeting meta */}
          <div
            style={{
              fontFamily: "var(--font-mono, 'Geist Mono', monospace)",
              fontSize: "11px",
              color: "var(--muted-foreground)",
              textAlign: "center",
            }}
          >
            <span
              style={{
                fontFamily: "var(--font-display, 'Fraunces', serif)",
                fontSize: "13px",
                fontStyle: "italic",
                color: "var(--foreground)",
                fontWeight: 500,
                marginRight: "8px",
              }}
            >
              Kronos · Wed
            </span>
            <span style={{ color: "var(--text-subtle, var(--muted-foreground))", margin: "0 6px" }}>·</span>
            LT {currentLayout.ltSeats}
            <span style={{ color: "var(--text-subtle, var(--muted-foreground))", margin: "0 6px" }}>·</span>
            Inner {currentLayout.innerPerSide} · Outer {currentLayout.outerPerSide}
            {showrunner && (
              <>
                <span style={{ color: "var(--text-subtle, var(--muted-foreground))", margin: "0 6px" }}>·</span>
                Showrunner:{" "}
                <span
                  style={{ color: "var(--bni-red, #CF202E)", fontWeight: 600 }}
                >
                  {showrunner}
                </span>
              </>
            )}
          </div>

          {/* Right: actions */}
          <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
            <button
              type="button"
              onClick={() => setHistoryOpen(true)}
              style={{
                fontFamily: "inherit",
                fontSize: "12px",
                fontWeight: 500,
                padding: "6px 12px",
                borderRadius: "5px",
                border: "1px solid var(--border)",
                background: "transparent",
                color: "var(--foreground)",
                cursor: "pointer",
                transition: "all 150ms ease",
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.background = "var(--accent, var(--card))";
                e.currentTarget.style.borderColor = "var(--border-strong, var(--border))";
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.background = "transparent";
                e.currentTarget.style.borderColor = "var(--border)";
              }}
            >
              History
            </button>

            {/* MR-4: Draft ↔ Published view toggle — only shown when both exist */}
            {isDraft && published && (
              <button
                type="button"
                onClick={() => setViewingPublished((v) => !v)}
                style={{
                  fontFamily: "inherit",
                  fontSize: "11px",
                  fontWeight: 500,
                  padding: "5px 10px",
                  borderRadius: "5px",
                  border: `1px solid ${viewingPublished ? "var(--bni-red, #CF202E)" : "var(--border)"}`,
                  background: viewingPublished ? "rgba(207,32,46,0.08)" : "transparent",
                  color: viewingPublished ? "var(--bni-red, #CF202E)" : "var(--foreground)",
                  cursor: "pointer",
                }}
              >
                {viewingPublished ? "Draft" : "View published"}
              </button>
            )}

            {isDraft && (
              <button
                type="button"
                onClick={handlePublish}
                disabled={publishMut.isPending}
                style={{
                  fontFamily: "inherit",
                  fontSize: "12px",
                  fontWeight: 600,
                  padding: "6px 12px",
                  borderRadius: "5px",
                  border: "1px solid var(--bni-red, #CF202E)",
                  background: "var(--bni-red, #CF202E)",
                  color: "white",
                  cursor: publishMut.isPending ? "not-allowed" : "pointer",
                  transition: "all 150ms ease",
                  opacity: publishMut.isPending ? 0.7 : 1,
                  display: "flex",
                  alignItems: "center",
                  gap: "6px",
                }}
                onMouseEnter={(e) => {
                  if (!publishMut.isPending) {
                    e.currentTarget.style.background = "#B91C28";
                    e.currentTarget.style.borderColor = "#B91C28";
                    e.currentTarget.style.boxShadow = "0 0 0 3px rgba(207,32,46,0.22)";
                  }
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.background = "var(--bni-red, #CF202E)";
                  e.currentTarget.style.borderColor = "var(--bni-red, #CF202E)";
                  e.currentTarget.style.boxShadow = "none";
                }}
              >
                {publishMut.isPending && (
                  <Loader2 className="animate-spin" style={{ width: 12, height: 12 }} />
                )}
                Publish
              </button>
            )}
          </div>
        </header>

        {/* ── Main body: chart + side panel ── */}
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "1fr 290px",
            flex: 1,
            minHeight: 0,
            overflow: "hidden",
          }}
        >
          {/* Chart canvas — fills available height; SeatingChart auto-scales */}
          <section
            style={{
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
                  {createDraftMut.isPending ? "Creating…" : "New draft"}
                </button>
              </div>
            )}

            {/* Mobile banner — read-only below the desktop breakpoint */}
            {!isDesktop && isDraft && (
              <div
                role="status"
                style={{
                  marginBottom: "12px",
                  padding: "10px 14px",
                  borderRadius: "6px",
                  background: "var(--card)",
                  border: "1px solid var(--seating-lock-strong, var(--border))",
                  display: "flex",
                  alignItems: "center",
                  gap: "10px",
                  color: "var(--foreground)",
                }}
              >
                <Smartphone size={16} aria-hidden="true" />
                <span style={{ fontSize: "12px", lineHeight: 1.4 }}>
                  <strong>Edit on desktop.</strong> Drag, lock, and shuffle are
                  disabled on small screens — viewing only.
                </span>
              </div>
            )}

            <SeatingChart
              layout={currentLayout}
              assignments={displayAssignments}
              selectedSeat={selectedSeat ?? undefined}
              onSeatClick={handleSeatClick}
              editable={isChartEditable(isDraft, isDesktop, viewingPublished)}
              showrunnerMemberIds={showrunnerMemberIds}
              powerTeamMemberIds={powerTeamMemberIds}
              onSwap={handleSeatSwap}
              onLockToggle={handleLockToggle}
            />
          </section>

          {/* Side panel — uses storedLayout so LayoutConfig shows max capacity for editing */}
          <SidePanel
            layout={storedLayout}
            assignments={displayAssignments}
            isDraft={isDraft}
            onLayoutChange={handleLayoutChange}
            onVisitorCountChange={setVisitorCount}
            visitorCount={visitorCount}
            onRandomize={handleRandomize}
            isRandomizing={randomizeMut.isPending}
            onApplyPrevious={handleApplyPrevious}
            onResetDraft={handleResetDraft}
            onImportCsv={handleImportCsv}
            activeMembers={activeMembers}
            showrunnerMemberIds={showrunnerMemberIds}
            onShowrunnerChange={handleShowrunnerChange}
            powerTeamMembers={powerTeamMembers}
            onAddPowerTeamMember={handleAddPowerTeamMember}
            onRemovePowerTeamMember={handleRemovePowerTeamMember}
            isAddingPowerTeam={addPowerTeamMut.isPending}
            chapterId={chapterId ?? ""}
            ignoreLocks={ignoreLocks}
            onIgnoreLocksChange={setIgnoreLocks}
          />
        </div>
      </div>

      {/* ── Seat editor (Phase 4) ── */}
      <SeatEditor
        seatNumber={selectedSeat}
        assignment={selectedAssignment}
        open={popoverOpen}
        isDraft={isDraft && !viewingPublished}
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

      {/* ── Publish confirm dialog ── */}
      <ConfirmDialog
        open={confirmPublish}
        title="Publish seating?"
        description="This will replace the currently published seating arrangement. Members will see the new layout immediately."
        confirmLabel="Publish"
        onConfirm={handlePublishConfirmed}
        onCancel={() => setConfirmPublish(false)}
      />

      {/* ── Reset draft confirm dialog ── */}
      <ConfirmDialog
        open={confirmReset}
        title="Reset draft?"
        description="This will permanently delete the current draft. The published arrangement (if any) will be preserved."
        confirmLabel="Reset"
        destructive
        onConfirm={handleResetConfirmed}
        onCancel={() => setConfirmReset(false)}
      />

      {/* ── CSV import dialog ── */}
      {chapterId && (
        <ImportCsvDialog
          open={importCsvOpen}
          chapterId={chapterId}
          onOpenChange={setImportCsvOpen}
        />
      )}

      {/* ── History panel ── */}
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
