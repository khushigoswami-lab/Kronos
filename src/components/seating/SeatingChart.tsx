"use client";

import { useEffect, useRef, useState, useCallback } from "react";
import {
  DndContext,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import type { ResolvedAssignment, SeatingLayout } from "@/types/seating";
import { buildColumnOrder } from "@/lib/seating/seat-layout";
import { SeatCell } from "./SeatCell";
import { SeatChip } from "./SeatChip";
import { HeadTable } from "./HeadTable";

export type SeatingChartProps = {
  layout: SeatingLayout;
  assignments: ResolvedAssignment[];
  selectedSeat?: number;
  onSeatClick?: (seatNumber: number) => void;
  /**
   * When true, seats are rendered as interactive SeatChips with drag-drop +
   * lock toggle. When false (read-only), original SeatCell visuals are used.
   */
  editable?: boolean;
  /** Member IDs designated as showrunners (up to 3) — each gets a star indicator. */
  showrunnerMemberIds?: (string | null)[];
  /** Member IDs in the power team — each gets a "P" badge. */
  powerTeamMemberIds?: string[];
  /** Drag-end callback — fires once per successful drop with the two seats to swap. */
  onSwap?: (sourceSeat: number, targetSeat: number) => void;
  /** Lock toggle for an individual seat (called when the user clicks the lock icon). */
  onLockToggle?: (seatNumber: number) => void;
};

/** Column header labels */
const COLUMN_LABELS: Record<string, string> = {
  middleLeft: "L Mid",
  outerLeft: "L Outer",
  innerLeft: "L Inner",
  innerRight: "R Inner",
  outerRight: "R Outer",
  middleRight: "R Mid",
};

// Width of the head table row: 3 SeatCells × 104px + 2 × 3px gap = 318px.
const HEAD_TABLE_WIDTH = 3 * 104 + 2 * 3;

/** Build a lookup map from seat number → ResolvedAssignment for O(1) access. */
function buildAssignmentMap(
  assignments: ResolvedAssignment[],
): Map<number, ResolvedAssignment> {
  const map = new Map<number, ResolvedAssignment>();
  for (const a of assignments) {
    map.set(a.seatNumber, a);
  }
  return map;
}

/** Returns a synthetic EMPTY assignment for seats not yet in assignments array. */
function emptyAssignment(seatNumber: number): ResolvedAssignment {
  return {
    seatNumber,
    assignmentType: "EMPTY",
    member: null,
    role: null,
    isVisitorAnchor: false,
  };
}

/** Small monospaced label above each column. */
function ColumnLabel({ label }: { label: string }) {
  return (
    <div
      style={{
        fontFamily: "var(--font-mono, 'Geist Mono', monospace)",
        fontSize: "7px",
        textTransform: "uppercase",
        letterSpacing: "0.16em",
        color: "var(--text-subtle)",
        textAlign: "center",
        marginBottom: "4px",
        paddingBottom: "3px",
        borderBottom: "1px dashed var(--border)",
      }}
    >
      {label}
    </div>
  );
}

type ArmColumnProps = {
  label: string;
  seats: number[];
  aMap: Map<number, ResolvedAssignment>;
  selectedSeat?: number;
  onSeatClick?: (n: number) => void;
  animDelay: string;
  editable: boolean;
  showrunnerMemberIds: (string | null)[];
  powerTeamMemberIds: string[];
  onLockToggle?: (n: number) => void;
};

/** One arm column (label + seat cells). Renders SeatChip when editable, plain SeatCell otherwise. */
function ArmColumn({
  label,
  seats,
  aMap,
  selectedSeat,
  onSeatClick,
  animDelay,
  editable,
  showrunnerMemberIds,
  powerTeamMemberIds,
  onLockToggle,
}: ArmColumnProps) {
  return (
    <div
      className="seating-col"
      style={{ display: "flex", flexDirection: "column", gap: "1px", animationDelay: animDelay }}
    >
      <ColumnLabel label={label} />
      {seats.map((n) => {
        const a = aMap.get(n) ?? emptyAssignment(n);
        const isShowrunner =
          a.member !== null &&
          showrunnerMemberIds.some((id) => id != null && id === a.member?.id);
        const isPowerTeam =
          a.member !== null &&
          powerTeamMemberIds.includes(a.member.id);
        return editable ? (
          <SeatChip
            key={n}
            assignment={a}
            isShowrunner={isShowrunner}
            isPowerTeam={isPowerTeam}
            draggable
            isSelected={selectedSeat === n}
            onClick={onSeatClick}
            onLockToggle={onLockToggle}
          />
        ) : (
          <SeatCell
            key={n}
            assignment={a}
            isSelected={selectedSeat === n}
            onClick={onSeatClick}
            isPowerTeam={isPowerTeam}
          />
        );
      })}
    </div>
  );
}

/**
 * SeatingChart — BNI C-shape layout.
 *
 * Arm columns (from outermost to innermost on each side) extend upward from
 * the head table. An optional middle ring (middlePerSide > 0) adds a 3rd column
 * outside the outer ring on each side.
 * The Leadership Team sits horizontally at the bottom centre: VP | President | ST.
 *
 * Auto-scales to fit the available container height. When `editable` is true,
 * wraps the entire chart in a DndContext so seats can be drag-swapped.
 */
export function SeatingChart({
  layout,
  assignments,
  selectedSeat,
  onSeatClick,
  editable = false,
  showrunnerMemberIds = [],
  powerTeamMemberIds = [],
  onSwap,
  onLockToggle,
}: SeatingChartProps) {
  const cols = buildColumnOrder(layout);
  const aMap = buildAssignmentMap(assignments);
  const hasMiddle = layout.middlePerSide > 0;

  const headAssignments = cols.head.map(
    (n) => aMap.get(n) ?? emptyAssignment(n),
  );

  // Inner columns: reverse so farthest-from-head is at top
  const innerLeftSeats = [...cols.innerLeft].reverse();
  const innerRightSeats = [...cols.innerRight].reverse();

  // Outer/middle columns: stored ascending [far…near] — render as-is (lowest = top = farthest)
  const outerLeftSeats = cols.outerLeft;
  const outerRightSeats = cols.outerRight;
  const middleLeftSeats = cols.middleLeft;
  const middleRightSeats = cols.middleRight;

  // Auto-scale: shrink chart to fit container height
  const containerRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1);

  useEffect(() => {
    const measure = () => {
      if (!containerRef.current || !chartRef.current) return;
      const availH = containerRef.current.clientHeight - 8;
      const chartH = chartRef.current.scrollHeight;
      if (chartH > 0) setScale(Math.min(1, availH / chartH));
    };
    measure();
    const ro = new ResizeObserver(measure);
    if (containerRef.current) ro.observe(containerRef.current);
    return () => ro.disconnect();
  }, [layout]);

  // Drag-drop sensors — small distance to avoid hijacking ordinary clicks.
  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: { distance: 6 },
    }),
  );

  const handleDragEnd = useCallback(
    (e: DragEndEvent) => {
      if (!onSwap) return;
      const { active, over } = e;
      if (!over || active.id === over.id) return;
      const sourceSeat = (active.data.current as { seatNumber?: number } | undefined)
        ?.seatNumber;
      const targetSeat = (over.data.current as { seatNumber?: number } | undefined)
        ?.seatNumber;
      if (typeof sourceSeat === "number" && typeof targetSeat === "number") {
        onSwap(sourceSeat, targetSeat);
      }
    },
    [onSwap],
  );

  // Animation delays: outermost columns animate first (stagger inward toward centre)
  const delays = hasMiddle
    ? { outerLeft: "0ms", middleLeft: "30ms", innerLeft: "70ms", innerRight: "110ms", middleRight: "150ms", outerRight: "190ms", head: "230ms" }
    : { outerLeft: "20ms", innerLeft: "60ms", innerRight: "100ms", outerRight: "140ms", head: "220ms" };

  const animStyle = `
    @keyframes seating-fadeUp {
      from { opacity: 0; transform: translateY(6px); }
      to   { opacity: 1; transform: translateY(0); }
    }
    .seating-col {
      animation: seating-fadeUp 300ms ease-out backwards;
    }
    @media (prefers-reduced-motion: reduce) {
      .seating-col { animation: none; }
    }
    .seat:hover {
      background: var(--card-hover) !important;
      border-color: var(--border-strong) !important;
    }
    .seat:focus-visible {
      outline: 2px solid var(--bni-red, #CF202E);
      outline-offset: 1px;
    }
  `;

  const chart = (
    <div
      ref={containerRef}
      style={{ width: "100%", height: "100%", display: "flex", alignItems: "flex-start", justifyContent: "center" }}
    >
      <style dangerouslySetInnerHTML={{ __html: animStyle }} />

      <div
        ref={chartRef}
        style={{
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          padding: "4px 0",
          transformOrigin: "top center",
          transform: scale < 1 ? `scale(${scale})` : undefined,
        }}
      >
        {/* ── Arm columns ── */}
        <div style={{ display: "flex", alignItems: "flex-end", gap: "6px" }}>
          {/* Outer Left (outermost arm column) */}
          <ArmColumn
            label={COLUMN_LABELS.outerLeft}
            seats={outerLeftSeats}
            aMap={aMap}
            selectedSeat={selectedSeat}
            onSeatClick={onSeatClick}
            animDelay={delays.outerLeft}
            editable={editable}
            showrunnerMemberIds={showrunnerMemberIds}
            powerTeamMemberIds={powerTeamMemberIds}
            onLockToggle={onLockToggle}
          />

          {/* Middle Left (optional, between outer and inner) */}
          {hasMiddle && (
            <ArmColumn
              label={COLUMN_LABELS.middleLeft}
              seats={middleLeftSeats}
              aMap={aMap}
              selectedSeat={selectedSeat}
              onSeatClick={onSeatClick}
              animDelay={delays.middleLeft!}
              editable={editable}
              showrunnerMemberIds={showrunnerMemberIds}
              powerTeamMemberIds={powerTeamMemberIds}
              onLockToggle={onLockToggle}
            />
          )}

          {/* Inner Left (closest to centre gap) */}
          <ArmColumn
            label={COLUMN_LABELS.innerLeft}
            seats={innerLeftSeats}
            aMap={aMap}
            selectedSeat={selectedSeat}
            onSeatClick={onSeatClick}
            animDelay={delays.innerLeft}
            editable={editable}
            showrunnerMemberIds={showrunnerMemberIds}
            powerTeamMemberIds={powerTeamMemberIds}
            onLockToggle={onLockToggle}
          />

          {/* Centre gap — matches head table width so LT row aligns beneath */}
          <div style={{ width: `${HEAD_TABLE_WIDTH}px`, flexShrink: 0 }} />

          {/* Inner Right (closest to centre gap) */}
          <ArmColumn
            label={COLUMN_LABELS.innerRight}
            seats={innerRightSeats}
            aMap={aMap}
            selectedSeat={selectedSeat}
            onSeatClick={onSeatClick}
            animDelay={delays.innerRight}
            editable={editable}
            showrunnerMemberIds={showrunnerMemberIds}
            powerTeamMemberIds={powerTeamMemberIds}
            onLockToggle={onLockToggle}
          />

          {/* Middle Right (optional, between inner and outer) */}
          {hasMiddle && (
            <ArmColumn
              label={COLUMN_LABELS.middleRight}
              seats={middleRightSeats}
              aMap={aMap}
              selectedSeat={selectedSeat}
              onSeatClick={onSeatClick}
              animDelay={delays.middleRight!}
              editable={editable}
              showrunnerMemberIds={showrunnerMemberIds}
              powerTeamMemberIds={powerTeamMemberIds}
              onLockToggle={onLockToggle}
            />
          )}

          {/* Outer Right (outermost arm column) */}
          <ArmColumn
            label={COLUMN_LABELS.outerRight}
            seats={outerRightSeats}
            aMap={aMap}
            selectedSeat={selectedSeat}
            onSeatClick={onSeatClick}
            animDelay={delays.outerRight}
            editable={editable}
            showrunnerMemberIds={showrunnerMemberIds}
            powerTeamMemberIds={powerTeamMemberIds}
            onLockToggle={onLockToggle}
          />
        </div>

        {/* ── Head Table — horizontal row at bottom centre ── */}
        <div
          className="seating-col"
          style={{ animationDelay: delays.head }}
        >
          <HeadTable
            assignments={headAssignments}
            selectedSeat={selectedSeat}
            onSeatClick={onSeatClick}
            showrunnerMemberIds={showrunnerMemberIds}
            powerTeamMemberIds={powerTeamMemberIds}
          />
        </div>
      </div>
    </div>
  );

  if (!editable) return chart;

  return (
    <DndContext sensors={sensors} onDragEnd={handleDragEnd}>
      {chart}
    </DndContext>
  );
}
