"use client";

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

/** Column header labels — matches mockup .col-label */
const COLUMN_LABELS: Record<string, string> = {
  outerLeft: "L Outer",
  innerLeft: "L Inner",
  innerRight: "R Inner",
  outerRight: "R Outer",
};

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
 * ColumnLabel — small monospaced label above each column.
 */
function ColumnLabel({ label }: { label: string }) {
  return (
    <div
      style={{
        fontFamily: "var(--mono, 'Geist Mono', monospace)",
        fontSize: "8px",
        textTransform: "uppercase",
        letterSpacing: "0.16em",
        color: "var(--text-subtle)",
        textAlign: "center",
        marginBottom: "5px",
        paddingBottom: "4px",
        borderBottom: "1px dashed var(--border)",
      }}
    >
      {label}
    </div>
  );
}

/**
 * SeatingChart — 5-column C-shape grid.
 *
 * Column order (left to right):
 *   outerLeft | innerLeft | head (HeadTable) | innerRight | outerRight
 *
 * Grid geometry matches mockup:
 *   grid-template-columns: auto auto 84px auto auto
 *   gap: 8px
 *   align-items: end   ← all columns bottom-align so head table sits at base
 *
 * Each side column:
 *   - Inner columns: seats rendered top-to-bottom = far→near (low number = near head,
 *     but the column grows upward due to align-items:end, so the visual "top" of the
 *     rendered list is farthest from head).
 *   - Outer columns: seats rendered top-to-bottom = far→near (low number = far,
 *     high number = near head). So outer arrays are reversed before rendering so the
 *     highest-numbered seat appears at the BOTTOM (nearest the head table).
 *
 * Animation: CSS fadeUp with staggered delay per column (matches mockup keyframes).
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

  /**
   * For inner columns: low seat = row 0 = nearest head.
   * The column aligns to the bottom (align-items:end), so we render from far
   * to near → top of the list is farthest from head (highest seat number).
   * We reverse the ascending innerLeft/innerRight arrays.
   */
  const innerLeftSeats = [...cols.innerLeft].reverse();
  const innerRightSeats = [...cols.innerRight].reverse();

  /**
   * For outer columns: low seat number = farthest from head, high = nearest.
   * The outerLeft/outerRight arrays are already ascending [low…high].
   * We want the highest number at the BOTTOM (nearest head), so we DON'T reverse —
   * the array naturally runs far→near top-to-bottom.
   */
  const outerLeftSeats = cols.outerLeft; // already [far…near] = [low…high]
  const outerRightSeats = cols.outerRight;

  const sideColStyle: React.CSSProperties = {
    display: "flex",
    flexDirection: "column",
    gap: "2px",
  };

  // fadeUp animation — injected once via a <style> tag embedded in the component.
  // This avoids needing a CSS module and keeps the component self-contained.
  const animStyle = `
    @keyframes seating-fadeUp {
      from { opacity: 0; transform: translateY(6px); }
      to   { opacity: 1; transform: translateY(0); }
    }
    .seating-col {
      animation: seating-fadeUp 350ms ease-out backwards;
    }
    .seating-col:nth-child(1) { animation-delay: 30ms; }
    .seating-col:nth-child(2) { animation-delay: 70ms; }
    .seating-col:nth-child(3) { animation-delay: 110ms; }
    .seating-col:nth-child(4) { animation-delay: 150ms; }
    .seating-col:nth-child(5) { animation-delay: 190ms; }
    .seating-seat:hover {
      background: var(--card-hover) !important;
      border-color: var(--border-strong) !important;
    }
  `;

  return (
    <>
      {/* Scoped animation styles — injected inline to keep component portable */}
      <style dangerouslySetInnerHTML={{ __html: animStyle }} />

      <div
        style={{
          display: "grid",
          gridTemplateColumns: "auto auto 84px auto auto",
          gap: "8px",
          alignItems: "end",
          justifyContent: "center",
          padding: "6px 0",
        }}
      >
        {/* ── Col 1: Outer Left ── */}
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

        {/* ── Col 2: Inner Left ── */}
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

        {/* ── Col 3: Head Table (center) ── */}
        <div className="seating-col" style={{ display: "flex", flexDirection: "column", justifyContent: "flex-end", alignItems: "center" }}>
          <HeadTable
            assignments={headAssignments}
            selectedSeat={selectedSeat}
            onSeatClick={onSeatClick}
          />
        </div>

        {/* ── Col 4: Inner Right ── */}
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

        {/* ── Col 5: Outer Right ── */}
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
    </>
  );
}
