"use client";

import type { ResolvedAssignment } from "@/types/seating";
import { SeatCell } from "./SeatCell";

export type HeadTableProps = {
  assignments: ResolvedAssignment[];
  selectedSeat?: number;
  onSeatClick?: (seatNumber: number) => void;
};

/**
 * HeadTable — the 3-seat Leadership Team row at the closed end of the C.
 * Matches mockup's `.col-center` with "↳ Leadership Team" label above the seats.
 */
export function HeadTable({ assignments, selectedSeat, onSeatClick }: HeadTableProps) {
  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        justifyContent: "flex-end",
        alignItems: "center",
      }}
    >
      {/* "↳ Leadership Team" label — matches mockup .head-table-label */}
      <div
        style={{
          fontFamily: "var(--font-mono, 'Geist Mono', monospace)",
          fontSize: "8px",
          textTransform: "uppercase",
          letterSpacing: "0.18em",
          color: "var(--bni-red)",
          textAlign: "center",
          marginBottom: "4px",
          paddingTop: "8px",
          borderTop: "1px solid var(--border)",
          width: "100%",
          fontWeight: 600,
        }}
      >
        ↳ Leadership Team
      </div>

      {/* 3 seat cards side by side */}
      <div style={{ display: "flex", gap: "3px" }}>
        {assignments.map((a) => (
          <SeatCell
            key={a.seatNumber}
            assignment={a}
            isSelected={selectedSeat === a.seatNumber}
            onClick={onSeatClick}
          />
        ))}
      </div>
    </div>
  );
}
