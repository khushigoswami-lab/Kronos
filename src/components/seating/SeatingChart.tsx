"use client";

import { useLayoutEffect, useRef, useState, useCallback } from "react";
import {
  DndContext,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import type { ResolvedAssignment, SeatingLayout } from "@/types/seating";
import { buildColumnOrder, computeArmWrap } from "@/lib/seating/seat-layout";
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

// ─── Geometry constants ────────────────────────────────────────────────────────
const SEAT_H = 22;             // px — SeatCell height (fixed; matches SeatCell.tsx)
const ROW_GAP = 1;             // px — gap between rows within an ArmColumn
const COL_GAP_PX = 6;         // px — gap between arm columns in the arm flex row
const HEAD_SEAT_GAP = 3;      // px — gap between SeatCells in HeadTable (HeadTable.tsx line 73)
const MIN_SEAT_W = 84;        // px — floor to keep seats legible on small screens
const MAX_SEAT_W = 240;       // px — generous cap so member names fit without truncation
const COL_LABEL_H = 14;      // px — ColumnLabel rendered height (7px text + 4mb + 3pb)
const HEAD_TABLE_H = 56;     // px — HeadTable rendered height (LT label + designation + seat)
const CHART_PAD_TB = 8;      // px — chartRef total vertical padding (padding: "4px 0")

type ArmWrap = { rowsPerCol: number; numCols: number };

type ChartGeom = {
  seatW: number;
  centerGap: number;
  scale: number;
  innerWrap: ArmWrap;
  outerWrap: ArmWrap;
  middleWrap: ArmWrap;
};

const DEFAULT_GEOM: ChartGeom = {
  seatW: 140,
  centerGap: 3 * 140 + 2 * 3 + 24,
  scale: 1,
  innerWrap: { rowsPerCol: 99, numCols: 1 },
  outerWrap: { rowsPerCol: 99, numCols: 1 },
  middleWrap: { rowsPerCol: 99, numCols: 1 },
};

// ─── Helpers ──────────────────────────────────────────────────────────────────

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

/**
 * Splits a flat seat array into sub-column chunks for arm-wrap rendering.
 * Preserves order — chunk[0] = topmost seats (farthest from head table).
 */
function chunkSeats(seats: number[], rowsPerCol: number): number[][] {
  if (seats.length === 0 || rowsPerCol <= 0 || seats.length <= rowsPerCol) {
    return [seats];
  }
  const result: number[][] = [];
  for (let i = 0; i < seats.length; i += rowsPerCol) {
    result.push(seats.slice(i, i + rowsPerCol));
  }
  return result;
}

/**
 * Computes seatW and centerGap that together fill availW to utilize the full UI.
 *
 * Gaps:
 * - Between arm columns: (N - 1) * COL_GAP_PX
 * - Between head table seats: (hSeats - 1) * HEAD_SEAT_GAP
 * - Center breathing room: 24px
 *
 * Formula:
 * (N + hSeats) * seatW + fixedGaps = availW
 * seatW = (availW - fixedGaps) / (N + hSeats)
 */
function solveGeom(
  availW: number,
  N: number,
  headSeats: number = 3,
): { seatW: number; centerGap: number } {
  const hSeats = Math.max(1, headSeats);
  if (N === 0 || availW <= 0) {
    return { seatW: 140, centerGap: hSeats * 140 + (hSeats - 1) * HEAD_SEAT_GAP + 24 };
  }

  const totalCols = N + hSeats;
  const fixedGaps = (N - 1) * COL_GAP_PX + (hSeats - 1) * HEAD_SEAT_GAP + 24;

  const rawS = (availW - fixedGaps) / totalCols;
  const seatW = Math.max(MIN_SEAT_W, Math.min(MAX_SEAT_W, Math.round(rawS)));

  const headTableW = hSeats * seatW + (hSeats - 1) * HEAD_SEAT_GAP;

  // Remaining width allocated to center gap so total chart width fills availW exactly
  const armWidthTotal = N * seatW + Math.max(0, N - 2) * COL_GAP_PX;
  const remainingForCenter = availW - armWidthTotal - 2 * COL_GAP_PX;

  // Center gap accommodates head table with clean margins, expanding to absorb remaining space
  const centerGap = Math.max(headTableW + 20, remainingForCenter);

  return { seatW, centerGap };
}

// ─── Sub-components ───────────────────────────────────────────────────────────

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
        minWidth: 0,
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

// ─── SeatingChart ─────────────────────────────────────────────────────────────

/**
 * SeatingChart — BNI C-shape layout.
 *
 * Arm columns (from outermost to innermost on each side) extend upward from
 * the head table. An optional middle ring (middlePerSide > 0) adds a 3rd column
 * outside the outer ring on each side.
 * The Leadership Team sits horizontally at the bottom centre: VP | President | ST.
 *
 * Fills the available container on BOTH axes (width + height), with upscaling
 * allowed so short rosters grow to fill 16:9. Arms that exceed the row budget
 * wrap rightward into adjacent sub-columns (arm-wrap), and seat width is fluid
 * — computed to fill the available width. When `editable` is true, wraps the
 * entire chart in a DndContext so seats can be drag-swapped.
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

  // Chart geometry state: seatW, centerGap, scale, arm wrap params
  const containerRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<HTMLDivElement>(null);
  const [geom, setGeom] = useState<ChartGeom>(DEFAULT_GEOM);

  useLayoutEffect(() => {
    const measure = () => {
      if (!containerRef.current || !chartRef.current) return;
      const availW = containerRef.current.clientWidth;
      const availH = containerRef.current.clientHeight - 8;
      if (availW <= 0 || availH <= 0) return;

      // Row budget: how many rows fit at scale=1
      const armBudget = Math.max(
        4,
        Math.floor((availH - CHART_PAD_TB - COL_LABEL_H - HEAD_TABLE_H) / (SEAT_H + ROW_GAP)),
      );

      // Arm wrap per arm type
      const innerWrap = computeArmWrap(layout.innerPerSide, armBudget);
      const outerWrap = computeArmWrap(layout.outerPerSide, armBudget);
      const middleWrap = hasMiddle
        ? computeArmWrap(layout.middlePerSide, armBudget)
        : { rowsPerCol: 0, numCols: 0 };

      // Total arm sub-columns across both sides
      const armColsPerSide =
        innerWrap.numCols + outerWrap.numCols + (hasMiddle ? middleWrap.numCols : 0);
      const N = armColsPerSide * 2;

      // Expected chart height based on the maximum rows in any arm
      const maxRows = Math.max(
        innerWrap.rowsPerCol,
        outerWrap.rowsPerCol,
        hasMiddle ? middleWrap.rowsPerCol : 0,
      );
      const expectedH = maxRows * (SEAT_H + ROW_GAP) + COL_LABEL_H + HEAD_TABLE_H + CHART_PAD_TB;

      // Height scale factor: if rows exceed available height, downscale slightly
      const heightScale = availH > 0 && expectedH > 0 ? availH / expectedH : 1;
      const scale = Math.min(1.15, Math.max(0.78, heightScale));

      // Solve for fluid seat width in unscaled coordinate space so the scaled visual width exactly equals availW
      const effectiveAvailW = availW / scale;
      const { seatW, centerGap } = solveGeom(effectiveAvailW, N, cols.head.length);

      setGeom({ seatW, centerGap, scale, innerWrap, outerWrap, middleWrap });
    };

    measure();
    const ro = new ResizeObserver(measure);
    if (containerRef.current) ro.observe(containerRef.current);
    return () => ro.disconnect();
  }, [layout, hasMiddle, cols.head.length]);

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

  // Arm chunks for sub-column rendering
  const outerLeftChunks = chunkSeats(outerLeftSeats, geom.outerWrap.rowsPerCol);
  const outerRightChunks = chunkSeats(outerRightSeats, geom.outerWrap.rowsPerCol);
  const innerLeftChunks = chunkSeats(innerLeftSeats, geom.innerWrap.rowsPerCol);
  const innerRightChunks = chunkSeats(innerRightSeats, geom.innerWrap.rowsPerCol);
  const middleLeftChunks = hasMiddle ? chunkSeats(middleLeftSeats, geom.middleWrap.rowsPerCol) : [];
  const middleRightChunks = hasMiddle ? chunkSeats(middleRightSeats, geom.middleWrap.rowsPerCol) : [];

  const chart = (
    <div
      ref={containerRef}
      style={{
        width: "100%",
        height: "100%",
        flex: 1,
        minHeight: 0,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <style dangerouslySetInnerHTML={{ __html: animStyle }} />

      <div
        ref={chartRef}
        style={{
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          padding: "4px 0",
          transformOrigin: "center center",
          transform: geom.scale !== 1 ? `scale(${geom.scale})` : undefined,
          // Fluid seat width propagated via CSS custom property to SeatCell + HeadTable
          '--seat-w': `${geom.seatW}px`,
        } as React.CSSProperties}
      >
        {/* ── Arm columns ── */}
        <div style={{ display: "flex", alignItems: "flex-end", gap: `${COL_GAP_PX}px` }}>

          {/* Outer Left — may wrap into multiple sub-columns */}
          {outerLeftChunks.map((chunk, i) => (
            <ArmColumn
              key={`outerLeft-${i}`}
              label={i === 0 ? COLUMN_LABELS.outerLeft : ""}
              seats={chunk}
              aMap={aMap}
              selectedSeat={selectedSeat}
              onSeatClick={onSeatClick}
              animDelay={delays.outerLeft}
              editable={editable}
              showrunnerMemberIds={showrunnerMemberIds}
              powerTeamMemberIds={powerTeamMemberIds}
              onLockToggle={onLockToggle}
            />
          ))}

          {/* Middle Left (optional) — may wrap */}
          {hasMiddle && middleLeftChunks.map((chunk, i) => (
            <ArmColumn
              key={`middleLeft-${i}`}
              label={i === 0 ? COLUMN_LABELS.middleLeft : ""}
              seats={chunk}
              aMap={aMap}
              selectedSeat={selectedSeat}
              onSeatClick={onSeatClick}
              animDelay={delays.middleLeft!}
              editable={editable}
              showrunnerMemberIds={showrunnerMemberIds}
              powerTeamMemberIds={powerTeamMemberIds}
              onLockToggle={onLockToggle}
            />
          ))}

          {/* Inner Left — may wrap */}
          {innerLeftChunks.map((chunk, i) => (
            <ArmColumn
              key={`innerLeft-${i}`}
              label={i === 0 ? COLUMN_LABELS.innerLeft : ""}
              seats={chunk}
              aMap={aMap}
              selectedSeat={selectedSeat}
              onSeatClick={onSeatClick}
              animDelay={delays.innerLeft}
              editable={editable}
              showrunnerMemberIds={showrunnerMemberIds}
              powerTeamMemberIds={powerTeamMemberIds}
              onLockToggle={onLockToggle}
            />
          ))}

          {/* Centre gap — stretches proportionally on wide screens */}
          <div style={{ width: `${geom.centerGap}px`, flexShrink: 0 }} />

          {/* Inner Right — may wrap */}
          {innerRightChunks.map((chunk, i) => (
            <ArmColumn
              key={`innerRight-${i}`}
              label={i === innerRightChunks.length - 1 ? COLUMN_LABELS.innerRight : ""}
              seats={chunk}
              aMap={aMap}
              selectedSeat={selectedSeat}
              onSeatClick={onSeatClick}
              animDelay={delays.innerRight}
              editable={editable}
              showrunnerMemberIds={showrunnerMemberIds}
              powerTeamMemberIds={powerTeamMemberIds}
              onLockToggle={onLockToggle}
            />
          ))}

          {/* Middle Right (optional) — may wrap */}
          {hasMiddle && middleRightChunks.map((chunk, i) => (
            <ArmColumn
              key={`middleRight-${i}`}
              label={i === middleRightChunks.length - 1 ? COLUMN_LABELS.middleRight : ""}
              seats={chunk}
              aMap={aMap}
              selectedSeat={selectedSeat}
              onSeatClick={onSeatClick}
              animDelay={delays.middleRight!}
              editable={editable}
              showrunnerMemberIds={showrunnerMemberIds}
              powerTeamMemberIds={powerTeamMemberIds}
              onLockToggle={onLockToggle}
            />
          ))}

          {/* Outer Right — may wrap */}
          {outerRightChunks.map((chunk, i) => (
            <ArmColumn
              key={`outerRight-${i}`}
              label={i === outerRightChunks.length - 1 ? COLUMN_LABELS.outerRight : ""}
              seats={chunk}
              aMap={aMap}
              selectedSeat={selectedSeat}
              onSeatClick={onSeatClick}
              animDelay={delays.outerRight}
              editable={editable}
              showrunnerMemberIds={showrunnerMemberIds}
              powerTeamMemberIds={powerTeamMemberIds}
              onLockToggle={onLockToggle}
            />
          ))}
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
