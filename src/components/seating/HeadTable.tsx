"use client";

import type { ResolvedAssignment } from "@/types/seating";
import { SeatCell } from "./SeatCell";

export type HeadTableProps = {
  assignments: ResolvedAssignment[];
  selectedSeat?: number;
  onSeatClick?: (seatNumber: number) => void;
  /** Member IDs designated as showrunners (up to 3) — each gets a star indicator. */
  showrunnerMemberIds: (string | null)[];
  /** Member IDs in the power team — each gets a "P" badge. */
  powerTeamMemberIds: string[];
};

// BNI convention: seat 1 = President (centre), 2 = VP (left), 3 = Sec/Treasurer (right)
const DESIGNATION: Record<number, string> = {
  1: "President",
  2: "VP",
  3: "Sec/Treasurer",
};

/**
 * HeadTable — the Leadership Team row at the closed end of the C.
 * Renders horizontally: VP (seat 2) | President (seat 1) | Sec/Treasurer (seat 3).
 * For non-standard ltSeats counts, falls back to natural ascending order.
 */
export function HeadTable({
  assignments,
  selectedSeat,
  onSeatClick,
  showrunnerMemberIds,
  powerTeamMemberIds,
}: HeadTableProps) {
  // Visual order: VP | President | Sec/Treasurer
  const displayOrder: ResolvedAssignment[] =
    assignments.length === 3
      ? [
          assignments.find((a) => a.seatNumber === 2) ?? assignments[1],
          assignments.find((a) => a.seatNumber === 1) ?? assignments[0],
          assignments.find((a) => a.seatNumber === 3) ?? assignments[2],
        ]
      : [...assignments];

  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
      }}
    >
      {/* "↳ Leadership Team" label */}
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

      {/* 3 seat cards with designation labels above each */}
      <div style={{ display: "flex", gap: "3px" }}>
        {displayOrder.map((a) => {
          // Mirror ArmColumn: a seat earns the star / badge only when its member
          // appears in the respective id list.
          const isShowrunner =
            a.member !== null &&
            showrunnerMemberIds.some((id) => id != null && id === a.member?.id);
          const isPowerTeam =
            a.member !== null && powerTeamMemberIds.includes(a.member.id);
          return (
            <div key={a.seatNumber} style={{ display: "flex", flexDirection: "column", alignItems: "center" }}>
              <span
                style={{
                  fontFamily: "var(--font-mono, 'Geist Mono', monospace)",
                  fontSize: "6px",
                  textTransform: "uppercase",
                  letterSpacing: "0.12em",
                  color: "var(--text-subtle)",
                  marginBottom: "2px",
                  fontWeight: 600,
                }}
              >
                {DESIGNATION[a.seatNumber] ?? String(a.seatNumber).padStart(3, "0")}
              </span>
              <SeatCell
                assignment={a}
                isSelected={selectedSeat === a.seatNumber}
                onClick={onSeatClick}
                isShowrunner={isShowrunner}
                isPowerTeam={isPowerTeam}
              />
            </div>
          );
        })}
      </div>
    </div>
  );
}
