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
};

/** Column header labels */
const COLUMN_LABELS: Record<string, string> = {
  outerLeft: "L Outer",
  innerLeft: "L Inner",
  innerRight: "R Inner",
  outerRight: "R Outer",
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

/**
 * SeatingChart — BNI C-shape layout.
 *
 * Four arm columns (outer-left, inner-left, inner-right, outer-right) extend
 * upward from the head table. The Leadership Team sits horizontally at the
 * bottom centre: VP | President | Sec/Treasurer.
 *
 * Auto-scales to fit the available container height so all seats are visible
 * without scrolling on desktop and laptop screens.
 */
export function SeatingChart({
  layout,
  assignments,
  selectedSeat,
  onSeatClick,
}: SeatingChartProps) {
  const cols = buildColumnOrder(layout);
  const aMap = buildAssignmentMap(assignments);

  const headAssignments = cols.head.map(
    (n) => aMap.get(n) ?? emptyAssignment(n),
  );

  // Inner columns: reverse so farthest-from-head is at top
  const innerLeftSeats = [...cols.innerLeft].reverse();
  const innerRightSeats = [...cols.innerRight].reverse();

  // Outer columns: stored ascending [far…near] — render as-is so lowest number is at top
  const outerLeftSeats = cols.outerLeft;
  const outerRightSeats = cols.outerRight;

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

  const sideColStyle: React.CSSProperties = {
    display: "flex",
    flexDirection: "column",
    gap: "1px",
  };

  const animStyle = `
    @keyframes seating-fadeUp {
      from { opacity: 0; transform: translateY(6px); }
      to   { opacity: 1; transform: translateY(0); }
    }
    .seating-col {
      animation: seating-fadeUp 300ms ease-out backwards;
    }
    .seating-col:nth-child(1) { animation-delay: 20ms; }
    .seating-col:nth-child(2) { animation-delay: 60ms; }
    .seating-col:nth-child(4) { animation-delay: 100ms; }
    .seating-col:nth-child(5) { animation-delay: 140ms; }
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

          {/* Col 1: Outer Left */}
          <div className="seating-col" style={sideColStyle}>
            <ColumnLabel label={COLUMN_LABELS.outerLeft} />
            {outerLeftSeats.map((n) => {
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

          {/* Col 2: Inner Left */}
          <div className="seating-col" style={sideColStyle}>
            <ColumnLabel label={COLUMN_LABELS.innerLeft} />
            {innerLeftSeats.map((n) => {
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

          {/* Centre gap — matches head table width so LT row aligns beneath */}
          <div style={{ width: `${HEAD_TABLE_WIDTH}px`, flexShrink: 0 }} />

          {/* Col 4: Inner Right */}
          <div className="seating-col" style={sideColStyle}>
            <ColumnLabel label={COLUMN_LABELS.innerRight} />
            {innerRightSeats.map((n) => {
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

          {/* Col 5: Outer Right */}
          <div className="seating-col" style={sideColStyle}>
            <ColumnLabel label={COLUMN_LABELS.outerRight} />
            {outerRightSeats.map((n) => {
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

        </div>

        {/* ── Head Table — horizontal row at bottom centre ── */}
        <div
          className="seating-col"
          style={{ animationDelay: "220ms" }}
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
