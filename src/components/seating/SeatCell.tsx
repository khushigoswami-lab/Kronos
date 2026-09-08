"use client";

import { Star, Lock } from "lucide-react";
import type { ResolvedAssignment } from "@/types/seating";

export type SeatCellProps = {
  assignment: ResolvedAssignment;
  isSelected?: boolean;
  onClick?: (seatNumber: number) => void;
  /** When true, renders a "P" badge indicating power team membership. */
  isPowerTeam?: boolean;
  /** When true, renders a showrunner star (matches the SeatChip star used in arm seats). */
  isShowrunner?: boolean;
  /** Optional lock toggle callback */
  onLockToggle?: (seatNumber: number) => void;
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
  if (a.assignmentType === "PERSON_LOCKED" || a.assignmentType === "ROLE_LOCKED") {
    if (a.role) return a.role.slug.slice(0, 3).toUpperCase();
    return null;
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
  onLockToggle,
}: SeatCellProps) {
  const name = resolveName(assignment);
  const tag = resolveTag(assignment);
  const variant = resolveVariant(assignment);
  const isLocked =
    assignment.assignmentType === "PERSON_LOCKED" ||
    assignment.assignmentType === "ROLE_LOCKED";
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
            border: "1.5px solid var(--seating-lock, #D97706)",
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
          fontSize: "10px",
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
          paddingRight: isLocked || tag ? "18px" : "2px",
          lineHeight: 1,
        } as React.CSSProperties}
      >
        {name}
      </span>

      {/* Lock symbol badge for locked seats */}
      {isLocked && variant !== "empty" && (
        <span
          aria-label={onLockToggle ? "Click to unlock seat" : "Locked seat"}
          title={
            onLockToggle
              ? "Locked seat — click to unlock"
              : assignment.role
                ? `Locked: ${assignment.role.name}`
                : "Locked seat"
          }
          onClick={
            onLockToggle
              ? (e) => {
                  e.stopPropagation();
                  onLockToggle(assignment.seatNumber);
                }
              : undefined
          }
          onPointerDown={
            onLockToggle
              ? (e) => {
                  e.stopPropagation();
                }
              : undefined
          }
          style={{
            position: "absolute",
            top: "2px",
            right: "3px",
            display: "inline-flex",
            alignItems: "center",
            justifyContent: "center",
            gap: "2px",
            color: "var(--lock-badge-text, #FFFFFF)",
            background: "var(--lock-badge-bg, var(--seating-lock, #D97706))",
            borderRadius: "3px",
            padding: tag ? "1px 4px" : "2px",
            minWidth: tag ? "auto" : "15px",
            height: "15px",
            boxShadow: "0 1px 2px rgba(0,0,0,0.15)",
            cursor: onLockToggle ? "pointer" : "default",
            pointerEvents: onLockToggle ? "auto" : "none",
            lineHeight: 1,
            zIndex: 2,
          }}
        >
          <Lock size={9} strokeWidth={2.6} />
          {tag && (
            <span
              style={{
                fontFamily: "var(--font-mono, 'Geist Mono', monospace)",
                fontSize: "7px",
                fontWeight: 700,
                textTransform: "uppercase",
                letterSpacing: "0.04em",
                lineHeight: 1,
              }}
            >
              {tag}
            </span>
          )}
        </span>
      )}

      {/* Other tags (e.g. Visitor "V") when not locked */}
      {!isLocked && tag && (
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
                  : "var(--seating-lock, #D97706)",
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
