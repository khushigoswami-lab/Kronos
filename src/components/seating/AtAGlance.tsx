"use client";

import type { ResolvedAssignment, SeatingLayout } from "@/types/seating";

type AtAGlanceProps = {
  assignments: ResolvedAssignment[];
  layout: SeatingLayout;
};

type StatRowProps = {
  label: string;
  value: number;
  /** Optional CSS color override for the value */
  valueColor?: string;
};

function StatRow({ label, value, valueColor }: StatRowProps) {
  return (
    <div
      className="flex justify-between items-baseline py-[3px]"
      aria-label={`${label}: ${value}`}
    >
      <span
        className="text-[11px]"
        style={{ color: "var(--muted-foreground)" }}
      >
        {label}
      </span>
      <span
        className="leading-none tabular-nums"
        style={{
          fontFamily: "var(--font-display, 'Fraunces', 'Times New Roman', serif)",
          fontSize: "15px",
          fontWeight: 500,
          letterSpacing: "-0.02em",
          color: valueColor ?? "var(--foreground)",
          fontVariationSettings: '"opsz" 144',
        }}
      >
        {value}
      </span>
    </div>
  );
}

export function AtAGlance({ assignments, layout }: AtAGlanceProps) {
  // Seated = members with a seat assignment OR role-locked seats (always occupied)
  const seated = assignments.filter(
    (a) => a.member !== null || a.assignmentType === "ROLE_LOCKED",
  ).length;

  const ltHead = assignments.filter(
    (a) => a.seatNumber <= layout.ltSeats,
  ).length;

  const locked = assignments.filter(
    (a) =>
      a.assignmentType === "PERSON_LOCKED" ||
      a.assignmentType === "ROLE_LOCKED",
  ).length;

  const visitorAnchors = assignments.filter((a) => a.isVisitorAnchor).length;

  const empty = assignments.filter(
    (a) => a.assignmentType === "EMPTY" && !a.isVisitorAnchor,
  ).length;

  return (
    <div className="panel-section">
      <h3
        style={{
          fontFamily: "var(--font-mono, 'Geist Mono', monospace)",
          fontSize: "9px",
          fontWeight: 600,
          letterSpacing: "0.18em",
          textTransform: "uppercase",
          color: "var(--text-subtle, var(--muted-foreground))",
          margin: "0 0 8px 0",
        }}
      >
        At a Glance
      </h3>

      <StatRow label="Seated" value={seated} />
      <StatRow
        label="LT (head)"
        value={ltHead}
        valueColor="var(--bni-red)"
      />
      <StatRow
        label="Locked"
        value={locked}
        valueColor="var(--seating-lock)"
      />
      <StatRow
        label="Visitor anchors"
        value={visitorAnchors}
        valueColor="var(--seating-visitor)"
      />
      <StatRow label="Empty" value={empty} />
    </div>
  );
}
