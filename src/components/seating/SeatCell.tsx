"use client";

import { Star } from "lucide-react";
import type { ResolvedAssignment } from "@/types/seating";

export type SeatCellProps = {
  assignment: ResolvedAssignment;
  isSelected?: boolean;
  onClick?: (seatNumber: number) => void;
  /** When true, renders a "P" badge indicating power team membership. */
  isPowerTeam?: boolean;
  /** When true, renders a showrunner star (matches the SeatChip star used in arm seats). */
  isShowrunner?: boolean;
};

/** Derives the display name from the resolved assignment. */
function resolveName(a: ResolvedAssignment): string {
  if (a.assignmentType === "EMPTY") return "—";
  if (a.member) return `${a.member.firstName} ${a.member.lastName}`;
  if (a.role) return a.role.name;
  return "—";
}

/**
 * Returns the tag label shown in the top-right of the seat cell.
 * Visitors get "V", locked roles show the slug (upper-cased, max 3 chars).
 */
function resolveTag(a: ResolvedAssignment): string | null {
  if (a.isVisitorAnchor) return "V";
  if ((a.assignmentType === "PERSON_LOCKED" || a.assignmentType === "ROLE_LOCKED") && a.role) {
    return a.role.slug.slice(0, 3).toUpperCase();
  }
  return null;
}

/**
 * CSS class variant for the seat card.
 * Must match mockup: free | locked | showrunner | visitor | empty
 */
function resolveVariant(a: ResolvedAssignment): string {
  if (a.assignmentType === "EMPTY") return "empty";
  if (a.isVisitorAnchor) return "visitor";
  // Seats with a role that has slug "lt" or "lp" (leadership president) are showrunner-styled
  if (
    (a.assignmentType === "PERSON_LOCKED" || a.assignmentType === "ROLE_LOCKED") &&
    a.role &&
    (a.role.slug === "lt" || a.role.slug === "lp")
  ) {
    return "showrunner";
  }
  if (a.assignmentType === "PERSON_LOCKED" || a.assignmentType === "ROLE_LOCKED") {
    return "locked";
  }
  return "free";
}

export function SeatCell({
  assignment,
  isSelected = false,
  onClick,
  isPowerTeam = false,
  isShowrunner = false,
}: SeatCellProps) {
  const name = resolveName(assignment);
  const tag = resolveTag(assignment);
  const variant = resolveVariant(assignment);
  const padded = String(assignment.seatNumber).padStart(3, "0");

  const handleClick = () => onClick?.(assignment.seatNumber);

  return (
    <div
      className="seat"
      data-variant={variant}
      data-selected={isSelected || undefined}
      onClick={handleClick}
      role="button"
      aria-label={`Seat ${padded}: ${name}${tag ? ` (${tag})` : ""}`}
      title={`${name}${assignment.role ? ` · ${assignment.role.name}` : ""}${assignment.assignmentType === "PERSON_LOCKED" || assignment.assignmentType === "ROLE_LOCKED" ? " · locked" : ""}`}
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") handleClick();
      }}
      style={
        {
          // Width is fluid — set via --seat-w on the chart container
          width: "var(--seat-w, 104px)",
          height: "22px",
          borderRadius: "4px",
          padding: "0 5px",
          position: "relative",
          display: "flex",
          alignItems: "center",
          cursor: "pointer",
          transition: "all 120ms ease",
          outline: isSelected ? "2px solid var(--bni-red)" : undefined,
          outlineOffset: isSelected ? "1px" : undefined,

          // Variant-specific backgrounds
          ...(variant === "locked" && {
            background:
              "linear-gradient(135deg, var(--card) 0%, var(--lock-soft) 100%)",
            border: "1px solid var(--lock-strong)",
          }),
          ...(variant === "showrunner" && {
            background:
              "linear-gradient(135deg, var(--card) 0%, var(--bni-red-soft) 100%)",
            border: "1px solid rgba(207,32,46,0.55)",
          }),
          ...(variant === "visitor" && {
            background:
              "linear-gradient(135deg, var(--card) 0%, var(--visitor-soft) 100%)",
            border: "1px dashed var(--visitor-strong)",
          }),
          ...(variant === "empty" && {
            background: "transparent",
            border: "1px dashed var(--border-strong)",
          }),
          ...(variant === "free" && {
            background: "var(--card)",
            border: "1px solid var(--border)",
          }),
        } as React.CSSProperties
      }
    >
      {/* Seat number — mono, subtle, fixed width */}
      <span
        style={{
          fontFamily: "var(--font-mono, 'Geist Mono', monospace)",
          fontSize: "8px",
          color: "var(--text-subtle)",
          letterSpacing: "0.04em",
          fontWeight: 600,
          width: "16px",
          flexShrink: 0,
        }}
      >
        {padded}
      </span>

      {/* Member / role name — display font, centered, ellipsis */}
      <span
        style={{
          fontSize: "13px",
          fontWeight: 500,
          letterSpacing: "-0.01em",
          color:
            variant === "visitor"
              ? "var(--seating-visitor, #6B9BD1)"
              : variant === "empty"
                ? "var(--text-subtle)"
                : "var(--foreground)",
          fontStyle: variant === "visitor" ? "italic" : undefined,
          fontFamily:
            variant === "empty"
              ? "var(--font-mono, 'Geist Mono', monospace)"
              : "var(--font-display, 'Fraunces', serif)",
          whiteSpace: "nowrap",
          overflow: "hidden",
          textOverflow: "ellipsis",
          flex: 1,
          textAlign: "center",
          paddingRight: tag ? "10px" : "2px",
          lineHeight: 1,
        } as React.CSSProperties}
      >
        {name}
      </span>

      {/* Tag top-right: LT, MC, V, etc. */}
      {tag && (
        <span
          style={{
            position: "absolute",
            top: "2px",
            right: "3px",
            fontFamily: "var(--font-mono, 'Geist Mono', monospace)",
            fontSize: "6px",
            fontWeight: 700,
            letterSpacing: "0.06em",
            textTransform: "uppercase",
            color:
              variant === "visitor"
                ? "var(--seating-visitor, #6B9BD1)"
                : variant === "showrunner"
                  ? "var(--bni-red)"
                  : "var(--seating-lock, #D4A574)",
          }}
        >
          {tag}
        </span>
      )}

      {/* Showrunner star — top-left corner (matches SeatChip; clears the top-right tag) */}
      {isShowrunner && variant !== "empty" && (
        <span
          aria-label="Showrunner"
          title="Showrunner"
          style={{
            position: "absolute",
            top: "1px",
            left: "1px",
            color: "var(--bni-red, #CF202E)",
            pointerEvents: "none",
            display: "flex",
            alignItems: "center",
          }}
        >
          <Star size={9} fill="currentColor" strokeWidth={1.5} />
        </span>
      )}

      {/* Power Team badge — bottom-left "P" indicator */}
      {isPowerTeam && variant !== "empty" && (
        <span
          aria-label="Power Team"
          title="Power Team"
          style={{
            position: "absolute",
            bottom: "2px",
            left: "3px",
            fontFamily: "var(--font-mono, 'Geist Mono', monospace)",
            fontSize: "6px",
            fontWeight: 700,
            letterSpacing: "0.06em",
            textTransform: "uppercase",
            color: "var(--seating-power-team, #7C3AED)",
            pointerEvents: "none",
          }}
        >
          P
        </span>
      )}
    </div>
  );
}
