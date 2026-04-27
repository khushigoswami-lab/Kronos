"use client";

import { useEffect, useRef, useState } from "react";
import type { ResolvedAssignment, SeatingLayout } from "@/types/seating";
import { buildColumnOrder } from "@/lib/seating/seat-layout";
import { SeatCell } from "./SeatCell";
import { HeadTable } from "./HeadTable";

export type SeatingChartProps = {
  layout: SeatingLayout;
  assignments: ResolvedAssignment[];
  selectedSeat?: number;
  onSeatClick?: (seatNumber: number) => void;
  /** How many seats per side to show. Trims from farthest-from-head end. Omit to show all. */
  displaySideCount?: number;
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
// The center spacer uses this width so the head table aligns perfectly beneath the gap.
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

/** One arm column (label + seat cells). */
function ArmColumn({
  label,
  seats,
  aMap,
  selectedSeat,
  onSeatClick,
  animDelay,
}: {
  label: string;
  seats: number[];
  aMap: Map<number, ResolvedAssignment>;
  selectedSeat?: number;
  onSeatClick?: (n: number) => void;
  animDelay: string;
}) {
  return (
    <div
      className="seating-col"
      style={{ display: "flex", flexDirection: "column", gap: "1px", animationDelay: animDelay }}
    >
      <ColumnLabel label={label} />
      {seats.map((n) => {
        const a = aMap.get(n) ?? emptyAssignment(n);
        return (
          <SeatCell
            key={n}
            assignment={a}
            isSelected={selectedSeat === n}
            onClick={onSeatClick}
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
 * Auto-scales to fit the available container height.
 */
export function SeatingChart({
  layout,
  assignments,
  selectedSeat,
  onSeatClick,
  displaySideCount,
}: SeatingChartProps) {
  const cols = buildColumnOrder(layout);
  const aMap = buildAssignmentMap(assignments);

  // How many seats per ring to display. When displaySideCount is set, trim from the
  // farthest-from-head end (low-numbered inner seats are nearest head; high-numbered
  // outer/middle seats are nearest head).
  const innerCount = displaySideCount !== undefined
    ? Math.min(displaySideCount, layout.innerPerSide)
    : layout.innerPerSide;
  const outerCount = displaySideCount !== undefined
    ? Math.min(Math.max(0, displaySideCount - layout.innerPerSide), layout.outerPerSide)
    : layout.outerPerSide;
  const middleCount = displaySideCount !== undefined
    ? Math.min(Math.max(0, displaySideCount - layout.innerPerSide - layout.outerPerSide), layout.middlePerSide)
    : layout.middlePerSide;

  const hasMiddle = middleCount > 0;

  const headAssignments = cols.head.map(
    (n) => aMap.get(n) ?? emptyAssignment(n),
  );

  // Inner: ascending [low→high], low=nearest head. Keep first innerCount, then reverse for display.
  const innerLeftSeats = [...cols.innerLeft.slice(0, innerCount)].reverse();
  const innerRightSeats = [...cols.innerRight.slice(0, innerCount)].reverse();

  // Outer/middle: ascending [low→high], high=nearest head. Keep last N (nearest-head seats).
  const outerLeftSeats = cols.outerLeft.slice(cols.outerLeft.length - outerCount);
  const outerRightSeats = cols.outerRight.slice(cols.outerRight.length - outerCount);
  const middleLeftSeats = cols.middleLeft.slice(cols.middleLeft.length - middleCount);
  const middleRightSeats = cols.middleRight.slice(cols.middleRight.length - middleCount);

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
  }, [layout, displaySideCount]);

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

  return (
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
          />
        </div>
      </div>
    </div>
  );
}
