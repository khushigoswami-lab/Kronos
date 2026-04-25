"use client";

import type { ResolvedAssignment } from "@/types/seating";

export type SeatCellProps = {
  assignment: ResolvedAssignment;
  isSelected?: boolean;
  onClick?: (seatNumber: number) => void;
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
    return "LT";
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

export function SeatCell({ assignment, isSelected = false, onClick }: SeatCellProps) {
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
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") handleClick();
      }}
      style={
        {
          // Base geometry — matches mockup
          width: "96px",
          height: "28px",
          borderRadius: "5px",
          padding: "0 6px",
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
              "linear-gradient(135deg, var(--card) 0%, var(--seating-lock-soft, rgba(212,165,116,0.10)) 100%)",
            border: "1px solid var(--seating-lock-strong, rgba(212,165,116,0.45))",
          }),
          ...(variant === "showrunner" && {
            background:
              "linear-gradient(135deg, var(--card) 0%, var(--bni-red-soft) 100%)",
            border: "1px solid rgba(207,32,46,0.55)",
          }),
          ...(variant === "visitor" && {
            background:
              "linear-gradient(135deg, var(--card) 0%, var(--seating-visitor-soft, rgba(107,155,209,0.10)) 100%)",
            border: "1px dashed var(--seating-visitor-strong, rgba(107,155,209,0.45))",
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
          fontSize: "9px",
          color: "var(--text-subtle)",
          letterSpacing: "0.02em",
          fontWeight: 500,
          width: "18px",
          flexShrink: 0,
        }}
      >
        {padded}
      </span>

      {/* Member / role name — display font, centered, ellipsis */}
      <span
        style={{
          fontSize: "11px",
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
            fontSize: "7px",
            fontWeight: 600,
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
    </div>
  );
}
